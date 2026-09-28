import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { STONES_PREPROCESS_CONFIG, DESPOBLACION_PREPROCESS_CONFIG } from '../../domain/preprocessing/PreprocessSettings.js';
import { consumeJsonLines } from '../python/PythonRuntime.js';
import { modelDetectionRunKey } from './ModelDetectionStore.js';

export class DetectionProcessRunner {
  constructor({
    config,
    layout,
    jobs,
    eventBus,
    pythonRuntime,
    modelCatalog,
    splitter,
    previewService,
    store,
    recordProcessLog = null
  }) {
    this.config = config;
    this.layout = layout;
    this.jobs = jobs;
    this.eventBus = eventBus;
    this.pythonRuntime = pythonRuntime;
    this.modelCatalog = modelCatalog;
    this.splitter = splitter;
    this.previewService = previewService;
    this.store = store;
    this.recordProcessLog = recordProcessLog;
  }

  log(level, message, project) {
    const text = String(message ?? '').replace(/\s+$/, '');
    if (!text) return;
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        this.recordProcessLog?.execute({ source: 'detection', level, message: line, project });
      } catch (err) {
        console.error(`[detection] No se pudo persistir log: ${err.message}`);
      }
    }
  }

  requirePython() {
    if (this.pythonRuntime.isAvailable()) return;
    const error = new Error(`Python de detección no encontrado: ${this.config.detectionPython}`);
    error.status = 500;
    throw error;
  }

  async startModelDetection(projectName, body) {
    if (this.jobs.isDetectionBusy()) {
      const error = new Error('Ya hay un proceso de detección en ejecución');
      error.status = 409;
      throw error;
    }

    const conf = Math.min(0.99, Math.max(0.01, Number(body?.conf ?? 0.25)));
    let selectedModel;
    try {
      selectedModel = this.modelCatalog.resolve({
        model: body?.model,
        task: body?.task || 'detection',
        version: body?.version
      });
    } catch (error) {
      error.status = 400;
      throw error;
    }

    this.requirePython();
    const orthoPath = this.layout.resolveOrthophotoPath(projectName);
    if (!fs.existsSync(orthoPath)) {
      const error = new Error('Primero debes subir un ortomosaico al proyecto');
      error.status = 404;
      throw error;
    }

    const polyDir = this.layout.join(projectName, 'poligonos');
    let manifestPath = path.join(polyDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      await this.splitter.split(projectName, this.config.tiling.defaultTileSize, this.config.tiling.defaultTileFormat);
      manifestPath = path.join(polyDir, 'manifest.json');
    }

    this.store.migrateLegacy(projectName);
    const runKey = modelDetectionRunKey(selectedModel.model, selectedModel.task, selectedModel.version);
    const detectionsDir = this.layout.join(projectName, 'detecciones_modelo', 'runs', runKey);
    if (fs.existsSync(detectionsDir)) fs.rmSync(detectionsDir, { recursive: true, force: true });
    fs.mkdirSync(detectionsDir, { recursive: true });
    const previewPath = await this.previewService.ensurePreview(projectName);
    const overlayPath = path.join(detectionsDir, 'overlay.png');

    this.eventBus.emit('model_detection', {
      status: 'starting',
      message: `Iniciando ${selectedModel.label} · ${selectedModel.version}...`,
      project: projectName
    });

    this.jobs.modelDetectionProcess = this.pythonRuntime.spawnScript(this.config.scripts.detectStones, [
      '--input', polyDir,
      '--originals', polyDir,
      '--output', detectionsDir,
      '--model', selectedModel.path,
      '--manifest', manifestPath,
      '--preview', previewPath,
      '--overlay-out', overlayPath,
      '--task', selectedModel.task,
      '--color', selectedModel.color,
      '--label', selectedModel.label,
      '--conf', String(conf)
    ]);

    let outputBuffer = '';
    let lastError = '';
    this.jobs.modelDetectionProcess.stdout.on('data', (data) => {
      outputBuffer = consumeJsonLines(data, outputBuffer, (message) => {
        if (message.type === 'progress') {
          this.eventBus.emit('model_detection_progress', {
            project: projectName,
            current: message.current,
            total: message.total,
            filename: message.filename,
            detections: message.detections ?? 0
          });
        } else if (message.type === 'fatal') {
          lastError = message.error || lastError;
          this.log('error', message.error, projectName);
        }
      });
    });
    this.jobs.modelDetectionProcess.stderr.on('data', (data) => {
      this.log('error', data.toString(), projectName);
    });
    this.jobs.modelDetectionProcess.on('error', (error) => {
      this.jobs.modelDetectionProcess = null;
      this.log('error', error.message, projectName);
      this.eventBus.emit('model_detection', {
        status: 'error',
        project: projectName,
        message: 'No se pudo iniciar la detección.'
      });
    });
    this.jobs.modelDetectionProcess.on('close', (code) => {
      this.jobs.modelDetectionProcess = null;
      if (code !== 0) {
        this.log('error', lastError || `Falló con código ${code}`, projectName);
        this.eventBus.emit('model_detection', {
          status: 'error',
          project: projectName,
          message: lastError || 'No se pudo completar la detección.'
        });
        return;
      }
      const resultPath = path.join(detectionsDir, 'detections.json');
      try {
        const result = JSON.parse(fs.readFileSync(resultPath, 'utf-8'));
        fs.writeFileSync(resultPath, JSON.stringify({
          ...result,
          selected_model: selectedModel.model,
          selected_model_label: selectedModel.label,
          selected_model_color: selectedModel.color,
          selected_task: selectedModel.task,
          selected_version: selectedModel.version,
          run_key: runKey,
          confidence_threshold: conf
        }, null, 2));
      } catch { /* detector already reports malformed output */ }
      this.eventBus.emit('model_detection', {
        status: 'completed',
        project: projectName,
        message: 'Detección completada.'
      });
    });

    return { status: 'started' };
  }

  async startStonesDetection(projectName, body) {
    if (this.jobs.preprocessProcess || this.jobs.stonesDetectionProcess) {
      const error = new Error('Ya hay un proceso de preprocesamiento/detección en ejecución');
      error.status = 409;
      throw error;
    }
    const polyDir = this.layout.join(projectName, 'poligonos');
    const manifestPath = path.join(polyDir, 'manifest.json');
    if (!fs.existsSync(polyDir) || !fs.existsSync(manifestPath)) {
      const error = new Error('No hay polígonos/manifest para detección');
      error.status = 404;
      throw error;
    }
    if (!fs.existsSync(this.config.stonesModelPath)) {
      const error = new Error(`Modelo no encontrado: ${this.config.stonesModelPath}`);
      error.status = 404;
      throw error;
    }
    this.requirePython();

    const preprocDir = this.layout.join(projectName, 'preprocesadas');
    if (fs.existsSync(preprocDir)) fs.rmSync(preprocDir, { recursive: true, force: true });
    fs.mkdirSync(preprocDir, { recursive: true });
    const configPath = path.join(preprocDir, '_config.json');
    fs.writeFileSync(configPath, JSON.stringify(STONES_PREPROCESS_CONFIG, null, 2));
    const detectionsDir = this.layout.join(projectName, 'detecciones_piedras');
    if (fs.existsSync(detectionsDir)) fs.rmSync(detectionsDir, { recursive: true, force: true });
    fs.mkdirSync(detectionsDir, { recursive: true });
    const previewPath = await this.previewService.ensurePreview(projectName);
    const overlayPath = path.join(detectionsDir, 'overlay.png');

    this.eventBus.emit('stones_detection', { status: 'starting', message: 'Iniciando preprocesado para piedras...' });
    this.jobs.preprocessProcess = this.pythonRuntime.spawnScript(this.config.scripts.preprocess, [
      '--input', polyDir,
      '--output', preprocDir,
      '--config', configPath
    ]);

    let preprocBuffer = '';
    this.jobs.preprocessProcess.stdout.on('data', (data) => {
      preprocBuffer = consumeJsonLines(data, preprocBuffer, (msg) => {
        if (msg.type === 'progress') {
          this.eventBus.emit('stones_detection_progress', {
            phase: 'preprocess',
            current: msg.current,
            total: msg.total,
            filename: msg.filename
          });
        }
      });
    });
    this.jobs.preprocessProcess.stderr.on('data', (data) => {
      this.eventBus.emit('log', { message: `[Stones/Preproc] ${data.toString()}` });
    });
    this.jobs.preprocessProcess.on('close', (code) => {
      this.jobs.preprocessProcess = null;
      if (code !== 0) {
        this.eventBus.emit('stones_detection', { status: 'error', message: `Error preprocesando piedras (code ${code})` });
        return;
      }
      this.eventBus.emit('stones_detection', { status: 'processing', message: 'Preprocesado listo. Iniciando detección...' });
      this.jobs.stonesDetectionProcess = this.pythonRuntime.spawnScript(this.config.scripts.detectStones, [
        '--input', preprocDir,
        '--originals', polyDir,
        '--output', detectionsDir,
        '--model', this.config.stonesModelPath,
        '--manifest', manifestPath,
        '--preview', previewPath,
        '--overlay-out', overlayPath,
        '--conf', String(parseFloat(body?.conf ?? 0.25))
      ]);
      let detBuffer = '';
      this.jobs.stonesDetectionProcess.stdout.on('data', (data) => {
        detBuffer = consumeJsonLines(data, detBuffer, (msg) => {
          if (msg.type === 'progress') {
            this.eventBus.emit('stones_detection_progress', {
              phase: 'detection',
              current: msg.current,
              total: msg.total,
              filename: msg.filename,
              detections: msg.detections ?? 0
            });
          }
          if (msg.type === 'complete') {
            this.eventBus.emit('stones_detection_complete', {
              totalTiles: msg.count ?? 0,
              totalDetections: msg.detections ?? 0
            });
          }
        });
      });
      this.jobs.stonesDetectionProcess.stderr.on('data', (data) => {
        this.eventBus.emit('log', { message: `[Stones/Detect] ${data.toString()}` });
      });
      this.jobs.stonesDetectionProcess.on('close', (detCode) => {
        this.jobs.stonesDetectionProcess = null;
        if (detCode === 0) {
          this.eventBus.emit('stones_detection', { status: 'completed', message: 'Detección de piedras completada.' });
        } else {
          this.eventBus.emit('stones_detection', { status: 'error', message: `Error en detección de piedras (code ${detCode})` });
        }
      });
    });

    return { status: 'started' };
  }

  async startDespoblacionDetection(projectName, body) {
    if (this.jobs.preprocessProcess || this.jobs.stonesDetectionProcess || this.jobs.despoblacionDetectionProcess) {
      const error = new Error('Ya hay un proceso de preprocesamiento/detección en ejecución');
      error.status = 409;
      throw error;
    }
    const polyDir = this.layout.join(projectName, 'poligonos');
    const manifestPath = path.join(polyDir, 'manifest.json');
    if (!fs.existsSync(polyDir) || !fs.existsSync(manifestPath)) {
      const error = new Error('No hay polígonos/manifest para detección');
      error.status = 404;
      throw error;
    }
    const orthoPath = this.layout.resolveOrthophotoPath(projectName);
    if (!fs.existsSync(orthoPath)) {
      const error = new Error('Ortomosaico georreferenciado no encontrado');
      error.status = 404;
      throw error;
    }

    const autoCell = body?.autoCell !== false;
    const cellSizeM = parseFloat(body?.cellSizeM ?? 1.0);
    const vegThreshold = parseFloat(body?.vegThreshold ?? 20.0);
    const invertMask = Boolean(body?.invertMask);
    const preprocDir = this.layout.join(projectName, 'preprocesadas_despoblacion');
    if (fs.existsSync(preprocDir)) fs.rmSync(preprocDir, { recursive: true, force: true });
    fs.mkdirSync(preprocDir, { recursive: true });
    fs.writeFileSync(path.join(preprocDir, '_config.json'), JSON.stringify(DESPOBLACION_PREPROCESS_CONFIG, null, 2));
    const detectionsDir = this.layout.join(projectName, 'deteccion_despoblacion');
    if (fs.existsSync(detectionsDir)) fs.rmSync(detectionsDir, { recursive: true, force: true });
    fs.mkdirSync(detectionsDir, { recursive: true });
    const previewPath = await this.previewService.ensurePreview(projectName);
    const overlayPath = path.join(detectionsDir, 'overlay.png');
    const outlinePath = path.join(detectionsDir, 'outline.png');

    this.eventBus.emit('despoblacion', { status: 'starting', message: 'Iniciando preprocesado para despoblación...' });
    this.jobs.preprocessProcess = this.pythonRuntime.spawnScript(this.config.scripts.preprocess, [
      '--input', polyDir,
      '--output', preprocDir,
      '--config', path.join(preprocDir, '_config.json')
    ]);

    let preprocBuffer = '';
    this.jobs.preprocessProcess.stdout.on('data', (data) => {
      preprocBuffer = consumeJsonLines(data, preprocBuffer, (msg) => {
        if (msg.type === 'progress') {
          this.eventBus.emit('despoblacion_progress', {
            phase: 'preprocess',
            current: msg.current,
            total: msg.total,
            filename: msg.filename
          });
        }
      });
    });
    this.jobs.preprocessProcess.stderr.on('data', (data) => {
      this.eventBus.emit('log', { message: `[Despoblacion/Preproc] ${data.toString()}` });
    });
    this.jobs.preprocessProcess.on('close', (code) => {
      this.jobs.preprocessProcess = null;
      if (code !== 0) {
        this.eventBus.emit('despoblacion', { status: 'error', message: `Error preprocesando despoblación (code ${code})` });
        return;
      }
      this.eventBus.emit('despoblacion', { status: 'processing', message: 'Preprocesado listo. Analizando cobertura...' });
      this.jobs.despoblacionDetectionProcess = this.pythonRuntime.spawnScript(this.config.scripts.detectDespoblacion, [
        '--input', preprocDir,
        '--originals', polyDir,
        '--manifest', manifestPath,
        '--geotiff', orthoPath,
        '--preview', previewPath,
        '--overlay-out', overlayPath,
        '--outline-out', outlinePath,
        '--output', detectionsDir,
        '--cell-size-m', String(cellSizeM),
        '--veg-threshold', String(vegThreshold),
        ...(autoCell ? ['--auto-cell'] : []),
        ...(invertMask ? ['--invert-mask'] : [])
      ]);
      let detBuffer = '';
      this.jobs.despoblacionDetectionProcess.stdout.on('data', (data) => {
        detBuffer = consumeJsonLines(data, detBuffer, (msg) => {
          if (msg.type === 'log') this.eventBus.emit('log', { message: msg.message });
          if (msg.type === 'progress') {
            this.eventBus.emit('despoblacion_progress', {
              phase: 'detection',
              current: msg.current,
              total: msg.total,
              filename: msg.filename
            });
          }
          if (msg.type === 'complete') {
            this.eventBus.emit('despoblacion_complete', {
              totalTiles: msg.count ?? 0,
              regions: msg.regions ?? 0,
              levels: msg.levels ?? { '1': 0, '2': 0, '3': 0 },
              areaTotalM2: msg.area_total_m2 ?? 0
            });
          }
          if (msg.type === 'error') {
            this.eventBus.emit('log', { message: `[Despoblacion] ERROR: ${msg.message}` });
          }
        });
      });
      this.jobs.despoblacionDetectionProcess.stderr.on('data', (data) => {
        this.eventBus.emit('log', { message: `[Despoblacion/Detect] ${data.toString()}` });
      });
      this.jobs.despoblacionDetectionProcess.on('close', (detCode) => {
        this.jobs.despoblacionDetectionProcess = null;
        if (detCode === 0) {
          this.eventBus.emit('despoblacion', { status: 'completed', message: 'Detección de despoblación completada.' });
        } else {
          this.eventBus.emit('despoblacion', { status: 'error', message: `Error en detección de despoblación (code ${detCode})` });
        }
      });
    });

    return { status: 'started' };
  }
}
