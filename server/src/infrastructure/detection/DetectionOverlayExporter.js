import fs from 'fs';
import path from 'path';

export class DetectionOverlayExporter {
  constructor({ layout, config, pythonRuntime, store }) {
    this.layout = layout;
    this.config = config;
    this.pythonRuntime = pythonRuntime;
    this.store = store;
  }

  async exportModelGeoTiff(projectName) {
    const detectionsRoot = this.layout.join(projectName, 'detecciones_modelo');
    const combinedPath = path.join(detectionsRoot, 'combined_detections.json');
    const annotatedTif = path.join(detectionsRoot, 'ortomosaico_detecciones.tif');
    const orthoPath = this.layout.resolveOrthophotoPath(projectName);
    if (!orthoPath || !fs.existsSync(orthoPath)) {
      const error = new Error('Ortomosaico TIF no encontrado');
      error.status = 404;
      throw error;
    }

    const combined = this.store.readCombined(projectName);
    if (!combined.detections.length) {
      const error = new Error('No hay detecciones para exportar');
      error.status = 404;
      throw error;
    }

    const newestInput = Math.max(
      fs.statSync(orthoPath).mtimeMs,
      fs.statSync(this.config.scripts.makeOverlayTif).mtimeMs,
      ...combined.runs.map((run) => Number(run.modified_at || 0))
    );
    const needsRegeneration = !fs.existsSync(annotatedTif) || fs.statSync(annotatedTif).mtimeMs < newestInput;
    if (needsRegeneration) {
      fs.mkdirSync(detectionsRoot, { recursive: true });
      fs.writeFileSync(combinedPath, JSON.stringify(combined));
      await this.pythonRuntime.runToCompletion(this.config.scripts.makeOverlayTif, [
        '--tif', orthoPath,
        '--detections', combinedPath,
        '--output', annotatedTif
      ]);
    }

    return {
      filePath: annotatedTif,
      downloadName: `${projectName}_ortomosaico_detecciones.tif`
    };
  }

  async exportStonesGeoTiff(projectName) {
    const detectPath = this.layout.join(projectName, 'detecciones_piedras', 'detections.json');
    const annotatedTif = this.layout.join(projectName, 'detecciones_piedras', 'annotated_ortho.tif');
    if (!fs.existsSync(detectPath)) {
      const error = new Error('No hay detecciones para este proyecto');
      error.status = 404;
      throw error;
    }

    const orthoPath = this.layout.resolveOrthophotoPath(projectName);
    if (!orthoPath || !fs.existsSync(orthoPath)) {
      const error = new Error('Ortomosaico TIF no encontrado');
      error.status = 404;
      throw error;
    }

    const needsRegen = !fs.existsSync(annotatedTif)
      || fs.statSync(annotatedTif).mtimeMs < fs.statSync(detectPath).mtimeMs;
    if (needsRegen) {
      await this.pythonRuntime.runToCompletion(this.config.scripts.makeOverlayTif, [
        '--tif', orthoPath,
        '--detections', detectPath,
        '--output', annotatedTif
      ]);
    }

    return {
      filePath: annotatedTif,
      downloadName: `${projectName}_piedras_detecciones.tif`
    };
  }
}
