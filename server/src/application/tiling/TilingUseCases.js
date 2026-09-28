import { TileSpec } from '../../domain/tiling/TileSpec.js';

export class SplitProjectTiles {
  constructor(splitter, config) {
    this.splitter = splitter;
    this.config = config;
  }

  execute(projectName, { tileSize, tileFormat } = {}) {
    const spec = new TileSpec({
      size: tileSize ?? this.config.tiling.defaultTileSize,
      format: tileFormat ?? this.config.tiling.defaultTileFormat
    });
    return this.splitter.split(projectName, spec.size, spec.format).then((tiles) => ({
      success: true,
      count: tiles.length,
      tileSize: spec.size,
      tileFormat: spec.format,
      tiles
    }));
  }
}

export class EnsureProjectPolygons {
  constructor(layout, splitter, config) {
    this.layout = layout;
    this.splitter = splitter;
    this.config = config;
  }

  async execute(projectName) {
    const fs = this.layout.fileSystem;
    const orthoPath = this.layout.resolveOrthophotoPath(projectName);
    const polyDir = this.layout.join(projectName, 'poligonos');
    const hasOrtho = fs.existsSync(orthoPath);
    const hasPolygons = fs.existsSync(polyDir)
      && fs.readdirSync(polyDir).filter((file) => this.splitter.isPolygonTileFile(file)).length > 0;
    if (hasOrtho && !hasPolygons) {
      const tiles = await this.splitter.split(
        projectName,
        this.config.tiling.defaultTileSize,
        this.config.tiling.defaultTileFormat
      );
      return { generated: true, count: tiles?.length ?? 0 };
    }
    return { generated: false, reason: hasPolygons ? 'already_exists' : 'no_orthophoto' };
  }
}
