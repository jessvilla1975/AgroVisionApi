import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

export class SharpOrthomosaicSplitter {
  constructor({ layout, eventBus, config }) {
    this.layout = layout;
    this.eventBus = eventBus;
    this.config = config;
  }

  isPolygonTileFile(name) {
    return this.config.tiling.polygonTilePattern.test(name);
  }

  async writePolygonTile(sharpInstance, tilePath, tileFormat) {
    if (tileFormat === 'jpeg') {
      await sharpInstance
        .jpeg({ quality: 100, chromaSubsampling: '4:4:4', mozjpeg: true })
        .toFile(tilePath);
      return;
    }
    await sharpInstance
      .png({ compressionLevel: 1, palette: false })
      .toFile(tilePath);
  }

  async split(projectName, tileSize, tileFormat) {
    const { minContentRatio } = this.config.tiling;
    const orthoPath = this.layout.resolveOrthophotoPath(projectName);
    if (!fs.existsSync(orthoPath)) {
      this.eventBus.emit('log', { message: '[Polígonos] Ortomosaico no encontrado, omitiendo división.' });
      return [];
    }

    const polyDir = this.layout.join(projectName, 'poligonos');
    if (fs.existsSync(polyDir)) fs.rmSync(polyDir, { recursive: true, force: true });
    fs.mkdirSync(polyDir, { recursive: true });

    this.eventBus.emit('progress', { percent: 100, stage: 'Dividiendo ortomosaico en polígonos...' });
    this.eventBus.emit('log', { message: '[Polígonos] Leyendo metadatos del ortomosaico...' });

    const metadata = await sharp(orthoPath).metadata();
    const { width, height, channels } = metadata;
    const hasAlpha = channels === 4;
    this.eventBus.emit('log', { message: `[Polígonos] Ortomosaico: ${width}x${height} px, ${channels} canales` });

    const cols = Math.ceil(width / tileSize);
    const rows = Math.ceil(height / tileSize);
    const totalTiles = cols * rows;
    const formatLabel = tileFormat === 'jpeg' ? 'JPEG (calidad máxima)' : 'PNG (sin pérdida)';
    this.eventBus.emit('log', { message: `[Polígonos] Grilla: ${cols}x${rows} = ${totalTiles} tiles de ${tileSize}x${tileSize} px, formato ${formatLabel}` });
    this.eventBus.emit('log', { message: `[Polígonos] Descartando tiles con menos de ${minContentRatio * 100}% de contenido real...` });

    let tileIndex = 0;
    let skipped = 0;
    const results = [];

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        tileIndex++;
        const x = col * tileSize;
        const y = row * tileSize;
        const w = Math.min(tileSize, width - x);
        const h = Math.min(tileSize, height - y);

        try {
          const tileBuffer = await sharp(orthoPath)
            .extract({ left: x, top: y, width: w, height: h })
            .raw()
            .toBuffer();

          const pixelCount = w * h;
          let contentPixels = 0;
          const stride = hasAlpha ? 4 : 3;

          for (let i = 0; i < tileBuffer.length; i += stride) {
            const r = tileBuffer[i];
            const g = tileBuffer[i + 1];
            const b = tileBuffer[i + 2];
            const a = hasAlpha ? tileBuffer[i + 3] : 255;
            if (a > 10 && (r > 5 || g > 5 || b > 5)) contentPixels++;
          }

          const contentRatio = contentPixels / pixelCount;
          if (contentRatio < minContentRatio) {
            skipped++;
            continue;
          }

          const tileExt = tileFormat === 'jpeg' ? 'jpg' : 'png';
          const tileName = `tile_r${String(row + 1).padStart(3, '0')}_c${String(col + 1).padStart(3, '0')}.${tileExt}`;
          const tilePath = path.join(polyDir, tileName);
          const tileSharp = sharp(tileBuffer, { raw: { width: w, height: h, channels } })
            .flatten({ background: { r: 255, g: 255, b: 255 } });
          await this.writePolygonTile(tileSharp, tilePath, tileFormat);

          const stat = fs.statSync(tilePath);
          const sizeMB = (stat.size / (1024 * 1024)).toFixed(2);
          results.push({
            name: tileName,
            size: stat.size,
            sizeMB,
            width: w,
            height: h,
            format: tileFormat,
            contentPct: (contentRatio * 100).toFixed(0)
          });
          this.eventBus.emit('polygon_created', { name: tileName, sizeMB, index: tileIndex, total: totalTiles });
        } catch (err) {
          this.eventBus.emit('log', { message: `[Polígonos] Error tile ${row + 1},${col + 1}: ${err.message}` });
        }

        if (tileIndex % 10 === 0 || tileIndex === totalTiles) {
          const pct = Math.round((tileIndex / totalTiles) * 100);
          this.eventBus.emit('progress', {
            percent: 100,
            stage: `Dividiendo ortomosaico... ${pct}% (${results.length} tiles, ${skipped} vacíos)`
          });
        }
      }
    }

    this.eventBus.emit('log', { message: `[Polígonos] Completado: ${results.length} tiles guardados, ${skipped} vacíos descartados` });
    this.eventBus.emit('polygons_complete', { count: results.length, tiles: results });

    const manifest = {
      project: projectName,
      sourceFile: `odm_orthophoto/${path.basename(orthoPath)}`,
      sourceWidth: width,
      sourceHeight: height,
      tileSize,
      tileFormat,
      gridCols: cols,
      gridRows: rows,
      totalPossible: totalTiles,
      tilesGenerated: results.length,
      tilesSkipped: skipped,
      maxFileSizeMB: 20,
      tiles: results
    };
    fs.writeFileSync(path.join(polyDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    return results;
  }

  listTiles(projectName) {
    const polyDir = this.layout.join(projectName, 'poligonos');
    if (!fs.existsSync(polyDir)) return [];
    return fs.readdirSync(polyDir)
      .filter((file) => this.isPolygonTileFile(file))
      .map((file) => {
        const stat = fs.statSync(path.join(polyDir, file));
        return {
          name: file,
          size: stat.size,
          sizeMB: (stat.size / (1024 * 1024)).toFixed(2)
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}
