import fs from 'fs';
import path from 'path';
import ExifParser from 'exif-parser';

export class ProjectAssetService {
  constructor({ config, layout, pythonRuntime, recordProcessLog = null }) {
    this.config = config;
    this.layout = layout;
    this.pythonRuntime = pythonRuntime;
    this.recordProcessLog = recordProcessLog;
  }

  readPhotoExif(filePath, name) {
    try {
      const buffer = fs.readFileSync(filePath);
      const gps = ExifParser.create(buffer).parse().tags;
      return {
        name,
        lat: gps.GPSLatitude ?? null,
        lng: gps.GPSLongitude ?? null,
        alt: gps.GPSAltitude ?? null
      };
    } catch {
      return { name, lat: null, lng: null, alt: null };
    }
  }

  listPhotos(projectName) {
    const imagesDir = this.layout.join(projectName, 'images');
    if (!fs.existsSync(imagesDir)) return [];
    return fs.readdirSync(imagesDir)
      .filter((file) => /\.(jpg|jpeg|png|tif|tiff)$/i.test(file))
      .map((file) => this.readPhotoExif(path.join(imagesDir, file), file));
  }

  listStats(projectName) {
    const statsDir = this.layout.join(projectName, 'opensfm', 'stats');
    if (!fs.existsSync(statsDir)) return { files: [], stats: null };
    const files = fs.readdirSync(statsDir).filter((file) => !file.endsWith('.aux.xml'));
    const statsFile = path.join(statsDir, 'stats.json');
    const stats = fs.existsSync(statsFile) ? JSON.parse(fs.readFileSync(statsFile, 'utf-8')) : null;
    return { files, stats };
  }

  listFiles(projectName) {
    const projectDir = this.layout.projectPath(projectName);
    if (!fs.existsSync(projectDir)) return [];
    const result = [];
    for (const entry of fs.readdirSync(projectDir, { withFileTypes: true })) {
      if (entry.name === 'images') continue;
      if (entry.isDirectory()) {
        result.push({ dir: entry.name, files: fs.readdirSync(path.join(projectDir, entry.name)) });
      } else {
        result.push({ dir: '.', files: [entry.name] });
      }
    }
    return result;
  }

  async overlayBounds(projectName) {
    const orthoPath = this.layout.resolveOrthophotoPath(projectName);
    if (!fs.existsSync(orthoPath)) {
      const error = new Error('Ortomosaico no encontrado');
      error.status = 404;
      throw error;
    }
    const previewDir = this.layout.join(projectName, '.preview');
    const cachePath = path.join(previewDir, 'orthophoto_overlay.json');
    fs.mkdirSync(previewDir, { recursive: true });
    const orthoMtime = fs.statSync(orthoPath).mtimeMs;
    if (fs.existsSync(cachePath)) {
      const cached = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
      if (cached?.sourceMtimeMs >= orthoMtime && Array.isArray(cached?.bounds)) {
        return { bounds: cached.bounds };
      }
    }
    try {
      const { stdout } = await this.pythonRuntime.runToCompletion(
        this.config.scripts.orthophotoBounds,
        [orthoPath]
      );
      const parsed = JSON.parse(stdout);
      if (!Array.isArray(parsed?.bounds)) {
        throw new Error(parsed?.error || 'No se pudo leer bounds del ortomosaico');
      }
      fs.writeFileSync(cachePath, JSON.stringify({ sourceMtimeMs: orthoMtime, bounds: parsed.bounds }, null, 2));
      return { bounds: parsed.bounds };
    } catch (error) {
      if (error.status === 404) throw error;
      this.recordProcessLog?.execute({
        source: 'overlay',
        level: 'error',
        message: error.message,
        project: projectName
      });
      const friendly = new Error('No se pudo georreferenciar el ortomosaico. Verifica que sea un GeoTIFF con coordenadas.');
      friendly.status = 500;
      throw friendly;
    }
  }

  async ensurePointCloudPreview(projectName) {
    const pointCloudPath = this.layout.resolvePointCloudPath(projectName);
    if (!pointCloudPath) {
      const error = new Error('Nube de puntos no encontrada');
      error.status = 404;
      throw error;
    }
    const previewDir = this.layout.join(projectName, '.preview');
    const previewPath = path.join(previewDir, 'pointcloud_view.png');
    const metaPath = path.join(previewDir, 'pointcloud_view_meta.json');
    fs.mkdirSync(previewDir, { recursive: true });
    const cloudMtime = fs.statSync(pointCloudPath).mtimeMs;
    let shouldRegenerate = !fs.existsSync(previewPath) || !fs.existsSync(metaPath);
    if (!shouldRegenerate) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
        shouldRegenerate = meta.sourcePath !== pointCloudPath || Number(meta.sourceMtimeMs) !== cloudMtime;
      } catch {
        shouldRegenerate = true;
      }
    }
    if (shouldRegenerate) {
      await this.pythonRuntime.runToCompletion(this.config.scripts.pointcloudPreview, [pointCloudPath, previewPath]);
      fs.writeFileSync(metaPath, JSON.stringify({ sourcePath: pointCloudPath, sourceMtimeMs: cloudMtime }, null, 2));
    }
    return previewPath;
  }

  async ensurePointCloudSample(projectName) {
    const pointCloudPath = this.layout.resolvePointCloudPath(projectName);
    if (!pointCloudPath) {
      const error = new Error('Nube de puntos no encontrada');
      error.status = 404;
      throw error;
    }
    const previewDir = this.layout.join(projectName, '.preview');
    const binPath = path.join(previewDir, 'pointcloud_sample_v2.bin');
    const metaPath = path.join(previewDir, 'pointcloud_sample_v2_meta.json');
    fs.mkdirSync(previewDir, { recursive: true });
    const cloudMtime = fs.statSync(pointCloudPath).mtimeMs;
    let shouldRegenerate = !fs.existsSync(binPath) || !fs.existsSync(metaPath);
    if (!shouldRegenerate) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
        shouldRegenerate = meta.sourcePath !== pointCloudPath
          || Number(meta.sourceMtimeMs) !== cloudMtime
          || Number(meta.maxPoints) !== this.config.pointCloudSampleMax;
      } catch {
        shouldRegenerate = true;
      }
    }
    if (shouldRegenerate) {
      await this.pythonRuntime.runToCompletion(this.config.scripts.pointcloudSample, [
        pointCloudPath,
        binPath,
        String(this.config.pointCloudSampleMax)
      ]);
      fs.writeFileSync(metaPath, JSON.stringify({
        sourcePath: pointCloudPath,
        sourceMtimeMs: cloudMtime,
        maxPoints: this.config.pointCloudSampleMax
      }, null, 2));
    }
    return binPath;
  }
}
