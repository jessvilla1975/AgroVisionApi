import fs from 'fs';
import sharp from 'sharp';

const DERIVED_DIRS = [
  '.preview',
  'poligonos',
  'preprocesadas',
  'preprocesadas_despoblacion',
  'detecciones_piedras',
  'detecciones_modelo',
  'deteccion_despoblacion'
];

export class ReplaceOrthophoto {
  constructor({ layout, splitter, eventBus, config }) {
    this.layout = layout;
    this.splitter = splitter;
    this.eventBus = eventBus;
    this.config = config;
  }

  async execute(projectName, uploadedFile) {
    if (!uploadedFile) {
      const error = new Error('Selecciona un ortomosaico GeoTIFF');
      error.status = 400;
      throw error;
    }

    try {
      for (const relativeDir of DERIVED_DIRS) {
        const dir = this.layout.join(projectName, relativeDir);
        if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
      }

      const metadata = await sharp(uploadedFile.path).metadata();
      if (!metadata.width || !metadata.height) {
        throw new Error('No se pudo leer el ortomosaico');
      }

      const tiles = await this.splitter.split(
        projectName,
        this.config.tiling.defaultTileSize,
        this.config.tiling.defaultTileFormat
      );
      this.eventBus.emit('orthophoto_uploaded', {
        project: projectName,
        tiles: tiles.length
      });

      return {
        ok: true,
        filename: uploadedFile.originalname,
        width: metadata.width,
        height: metadata.height,
        tiles: tiles.length
      };
    } catch (error) {
      if (uploadedFile.path && fs.existsSync(uploadedFile.path)) {
        fs.rmSync(uploadedFile.path, { force: true });
      }
      error.status = error.status || 400;
      throw error;
    }
  }
}
