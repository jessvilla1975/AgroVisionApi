import fs from 'fs';
import path from 'path';

export function modelDetectionRunKey(model, task, version) {
  return [model, task, version]
    .map((value) => String(value).replace(/[^a-zA-Z0-9_-]+/g, '_'))
    .join('__');
}

export class ModelDetectionStore {
  constructor({ layout, jobs }) {
    this.layout = layout;
    this.jobs = jobs;
  }

  migrateLegacy(projectName) {
    const detectionsRoot = this.layout.join(projectName, 'detecciones_modelo');
    const legacyResult = path.join(detectionsRoot, 'detections.json');
    if (!fs.existsSync(legacyResult)) return;

    const data = JSON.parse(fs.readFileSync(legacyResult, 'utf-8'));
    const runKey = modelDetectionRunKey(
      data.selected_model || 'legacy',
      data.selected_task || 'detection',
      data.selected_version || 'unknown'
    );
    const runDirectory = path.join(detectionsRoot, 'runs', runKey);
    const runResult = path.join(runDirectory, 'detections.json');
    if (fs.existsSync(runResult)) return;

    fs.mkdirSync(runDirectory, { recursive: true });
    fs.writeFileSync(runResult, JSON.stringify({ ...data, run_key: runKey }, null, 2));
    for (const name of ['tiles', 'overlay.png']) {
      const source = path.join(detectionsRoot, name);
      const destination = path.join(runDirectory, name);
      if (fs.existsSync(source) && !fs.existsSync(destination)) {
        fs.renameSync(source, destination);
      }
    }
    fs.rmSync(legacyResult, { force: true });
  }

  readCombined(projectName) {
    const detectionsRoot = this.layout.join(projectName, 'detecciones_modelo');
    const runsRoot = path.join(detectionsRoot, 'runs');
    const resultPaths = [];

    if (fs.existsSync(runsRoot)) {
      for (const entry of fs.readdirSync(runsRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const resultPath = path.join(runsRoot, entry.name, 'detections.json');
        if (fs.existsSync(resultPath)) resultPaths.push(resultPath);
      }
    }

    const legacyPath = path.join(detectionsRoot, 'detections.json');
    if (fs.existsSync(legacyPath)) resultPaths.push(legacyPath);
    if (!resultPaths.length) {
      this.jobs.combinedModelDetectionCache.delete(projectName);
      return { total_tiles: 0, total_detections: 0, detections: [], runs: [] };
    }

    const fingerprint = resultPaths
      .map((resultPath) => `${resultPath}:${fs.statSync(resultPath).mtimeMs}`)
      .sort()
      .join('|');
    const cached = this.jobs.combinedModelDetectionCache.get(projectName);
    if (cached?.fingerprint === fingerprint) return cached.data;

    const parsedResults = resultPaths.map((resultPath) => ({
      resultPath,
      modifiedAt: fs.statSync(resultPath).mtimeMs,
      data: JSON.parse(fs.readFileSync(resultPath, 'utf-8'))
    }));
    const newestBySelection = new Map();
    for (const item of parsedResults) {
      const data = item.data;
      const selectionKey = [
        data.selected_model || 'legacy',
        data.selected_task || 'detection',
        data.selected_version || 'unknown'
      ].join('__');
      const previous = newestBySelection.get(selectionKey);
      if (!previous || item.modifiedAt > previous.modifiedAt) {
        newestBySelection.set(selectionKey, item);
      }
    }

    const runs = [...newestBySelection.values()]
      .sort((a, b) => a.modifiedAt - b.modifiedAt)
      .map(({ data, resultPath, modifiedAt }) => {
        const runKey = data.run_key
          || (resultPath === legacyPath ? '__legacy__' : path.basename(path.dirname(resultPath)));
        const modelLabel = data.selected_model_label || data.selected_model || 'Modelo';
        return {
          ...data,
          run_key: runKey,
          model_label: modelLabel,
          modified_at: modifiedAt,
          detections: (data.detections || []).map((detection) => ({
            ...detection,
            run_key: runKey,
            model_label: modelLabel,
            model_id: data.selected_model || ''
          }))
        };
      });
    const latest = runs[runs.length - 1] || {};
    const detections = runs.flatMap((run) => run.detections);
    const combined = {
      total_tiles: runs.reduce((total, run) => total + Number(run.total_tiles || 0), 0),
      total_detections: detections.length,
      source_width: latest.source_width,
      source_height: latest.source_height,
      detections,
      runs: runs.map(({ detections: _detections, ...run }) => run)
    };
    this.jobs.combinedModelDetectionCache.set(projectName, { fingerprint, data: combined });
    return combined;
  }

  readJsonFile(filePath, fallback) {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  }

  existingFile(filePath) {
    return fs.existsSync(filePath) ? filePath : null;
  }

  readStones(projectName) {
    return this.readJsonFile(
      this.layout.join(projectName, 'detecciones_piedras', 'detections.json'),
      { total_tiles: 0, total_detections: 0, detections: [] }
    );
  }

  readDespoblacion(projectName) {
    return this.readJsonFile(
      this.layout.join(projectName, 'deteccion_despoblacion', 'despoblacion.json'),
      { regions: 0, levels: { '1': 0, '2': 0, '3': 0 }, cells: [] }
    );
  }

  resolveModelRunTile(projectName, runKey, filename) {
    const runDirectory = runKey === '__legacy__'
      ? this.layout.join(projectName, 'detecciones_modelo')
      : this.layout.join(projectName, 'detecciones_modelo', 'runs', path.basename(runKey));
    return this.existingFile(path.join(runDirectory, 'tiles', path.basename(filename)));
  }

  resolveModelLegacyTile(projectName, filename) {
    return this.existingFile(this.layout.join(
      projectName,
      'detecciones_modelo',
      'tiles',
      path.basename(filename)
    ));
  }

  resolveStonesTile(projectName, filename) {
    return this.existingFile(
      this.layout.join(projectName, 'detecciones_piedras', 'tiles', filename)
    );
  }

  resolveStonesOverlay(projectName) {
    return this.existingFile(this.layout.join(projectName, 'detecciones_piedras', 'overlay.png'));
  }

  resolveDespoblacionOverlay(projectName) {
    return this.existingFile(this.layout.join(projectName, 'deteccion_despoblacion', 'overlay.png'));
  }

  resolveDespoblacionOutline(projectName) {
    return this.existingFile(this.layout.join(projectName, 'deteccion_despoblacion', 'outline.png'));
  }

  clearModelDetections(projectName) {
    const detectionsRoot = this.layout.join(projectName, 'detecciones_modelo');
    try {
      if (fs.existsSync(detectionsRoot)) {
        fs.rmSync(detectionsRoot, { recursive: true, force: true, maxRetries: 8, retryDelay: 80 });
      }
    } catch (error) {
      const wrapped = new Error(
        'No se pudieron eliminar las detecciones guardadas. Cierra visores o archivos abiertos y vuelve a intentar.'
      );
      wrapped.status = 500;
      wrapped.cause = error;
      throw wrapped;
    }
    this.jobs.combinedModelDetectionCache.delete(projectName);
    return { ok: true, cleared: true };
  }
}
