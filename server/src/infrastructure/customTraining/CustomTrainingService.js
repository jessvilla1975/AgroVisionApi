import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import {
  baseModelName,
  buildRunName,
  estimateEta,
  normalizeTrainingConfig,
  taskFolder
} from '../../domain/customTraining/CustomTrainingConfig.js';
import { consumeJsonLines } from '../python/PythonRuntime.js';
import { HardwareMonitor, listGpus } from './HardwareMonitor.js';
import { browseFolder, inspectRoboflowDataset, writeResolvedYaml } from './RoboflowDataset.js';

function serviceError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  } else {
    child.kill('SIGTERM');
  }
}

function elapsedSeconds(startedAt, finishedAt) {
  if (!startedAt) return 0;
  const end = finishedAt ? Date.parse(finishedAt) : Date.now();
  return Math.max(0, Math.round((end - Date.parse(startedAt)) / 1000));
}

export class CustomTrainingService {
  constructor({ config, jobs, eventBus, trainingRuntime, recordProcessLog, modelDefinitions }) {
    this.config = config;
    this.jobs = jobs;
    this.eventBus = eventBus;
    this.trainingRuntime = trainingRuntime;
    this.recordProcessLog = recordProcessLog;
    this.modelDefinitions = modelDefinitions;
    this.hardware = new HardwareMonitor();
  }

  log(level, message) {
    for (const line of String(message ?? '').split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        this.recordProcessLog.execute({ source: 'entrenamiento', level, message: line, project: 'custom' });
      } catch (err) {
        console.error(`[entrenamiento] No se pudo persistir log: ${err.message}`);
      }
    }
  }

  browse(folder) {
    return browseFolder(folder);
  }

  inspect(folder) {
    return inspectRoboflowDataset(folder);
  }

  getStatus() {
    const status = this.jobs.customTrainingStatus;
    if (!status) return { training: null };
    return {
      training: {
        ...status,
        elapsedSeconds: elapsedSeconds(status.startedAt, status.finishedAt)
      }
    };
  }

  async options() {
    return {
      python: this.config.trainingPython,
      pythonReady: this.trainingRuntime.isAvailable(),
      gpus: await listGpus()
    };
  }

  runsDirectory(category, task) {
    const key = taskFolder(category, task);
    const taskConfig = this.modelDefinitions[category]?.tasks?.[key];
    if (typeof taskConfig === 'string') return taskConfig;
    if (taskConfig?.runsDirectory) return taskConfig.runsDirectory;
    return path.join(
      this.config.projectRoot,
      'models',
      category,
      key === 'segmentation' ? 'segmentation' : '',
      'runs'
    );
  }

  resolveBaseModel(task, size) {
    const name = baseModelName(task, size);
    const candidates = [
      path.join(this.config.projectRoot, name),
      path.join(this.config.projectRoot, 'models', 'weights', name)
    ];
    return candidates.find((file) => fs.existsSync(file)) || name;
  }

  assertIdle() {
    if (this.jobs.customTrainingProcess) throw serviceError('Ya hay un entrenamiento en curso.', 409);
  }

  start(raw) {
    this.assertIdle();
    const input = normalizeTrainingConfig(raw);
    const dataset = inspectRoboflowDataset(input.folder);
    if (!dataset.ready) {
      throw serviceError(dataset.warnings[0] || 'El dataset no está listo para entrenar.', 400);
    }
    if (!this.trainingRuntime.isAvailable()) {
      throw serviceError(`No se encontró el Python de entrenamiento: ${this.config.trainingPython}`, 500);
    }

    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 13);
    const runName = buildRunName({
      category: input.category,
      task: input.task,
      size: input.size,
      stamp,
      alias: input.runName || path.basename(dataset.folder)
    });
    const runsDir = this.runsDirectory(input.category, input.task);
    const stagingDir = path.join(runsDir, '.staging');
    fs.mkdirSync(stagingDir, { recursive: true });
    const dataYaml = writeResolvedYaml(dataset, path.join(stagingDir, `${runName}.yaml`));
    const trainConfig = {
      ...input,
      dataYaml,
      runsDir,
      runName,
      baseModel: this.resolveBaseModel(input.task, input.size),
      folder: dataset.folder,
      hasTest: dataset.splits.test.images > 0,
      trainImages: dataset.splits.train.images,
      validImages: dataset.splits.valid.images,
      testImages: dataset.splits.test.images
    };
    const configPath = path.join(stagingDir, `${runName}.json`);
    fs.writeFileSync(configPath, JSON.stringify(trainConfig, null, 2));

    const status = {
      status: 'starting',
      category: input.category,
      task: input.task,
      run: runName,
      epoch: 0,
      total: input.epochs,
      batch: 0,
      batchTotal: 0,
      metrics: null,
      summary: null,
      history: [],
      epochDurations: [],
      hardware: null,
      hardwareHistory: [],
      etaSeconds: null,
      message: 'Preparando YOLO y el dataset…',
      dataset,
      config: input,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      final: null,
      finalTest: null
    };
    this.jobs.customTrainingStatus = status;
    const publish = (patch = {}) => {
      Object.assign(status, patch, { elapsedSeconds: elapsedSeconds(status.startedAt, status.finishedAt) });
      this.eventBus.emit('custom_training', { ...status });
    };
    publish({});
    this.log('info', `Entrenamiento ${runName} (${input.task}, ${input.epochs} épocas)`);

    const child = this.trainingRuntime.spawn([
      this.config.scripts.customTrain,
      '--config',
      configPath
    ], { shell: false });
    this.jobs.customTrainingProcess = child;

    this.hardware.start((sample) => {
      if (!this.jobs.customTrainingProcess) return;
      const hardwareHistory = [...status.hardwareHistory, sample].slice(-60);
      publish({ hardware: sample, hardwareHistory });
    });

    let buffer = '';
    let fatal = '';
    let finalMessage = null;
    child.stdout.on('data', (data) => {
      buffer = consumeJsonLines(data, buffer, (msg) => {
        if (msg.type === 'started') {
          publish({
            status: 'running',
            run: msg.run,
            message: msg.gpu ? `Entrenando en ${msg.gpu}` : 'Entrenando (CPU)'
          });
        } else if (msg.type === 'epoch_start') {
          publish({
            status: 'running',
            epoch: msg.epoch,
            total: msg.total,
            batch: 0,
            message: `Época ${msg.epoch} de ${msg.total}`
          });
        } else if (msg.type === 'batch') {
          publish({
            status: 'running',
            epoch: msg.epoch,
            total: msg.total,
            batch: msg.batch,
            batchTotal: msg.batchTotal
          });
        } else if (msg.type === 'epoch') {
          const history = [...status.history.filter((item) => item.epoch !== msg.epoch), {
            epoch: msg.epoch,
            ...msg.summary,
            seconds: msg.seconds
          }].sort((a, b) => a.epoch - b.epoch);
          const epochDurations = [...status.epochDurations, msg.seconds].slice(-8);
          publish({
            status: 'running',
            epoch: msg.epoch,
            total: msg.total,
            metrics: msg.metrics,
            summary: msg.summary,
            history,
            epochDurations,
            etaSeconds: estimateEta(epochDurations, msg.epoch, msg.total),
            message: `Época ${msg.epoch} de ${msg.total} lista`
          });
        } else if (msg.type === 'complete') {
          finalMessage = msg;
        } else if (msg.type === 'fatal') {
          fatal = msg.error;
          this.log('error', msg.error);
        } else if (msg.line) {
          this.log('info', msg.line);
        }
      });
    });
    child.stderr.on('data', (data) => this.log('info', data.toString()));
    child.on('close', (code) => {
      this.hardware.stop();
      this.jobs.customTrainingProcess = null;
      if (status.status === 'cancelled') return;
      if (code === 0 && finalMessage) {
        publish({
          status: 'completed',
          run: finalMessage.run,
          final: finalMessage.metrics,
          finalTest: finalMessage.testMetrics || null,
          etaSeconds: 0,
          message: (status.epoch && status.total && status.epoch < status.total
            ? `Paró en la época ${status.epoch} de ${status.total}. La paciencia es ${status.config?.patience ?? 0}: YOLO corta si el mAP no mejora durante esas épocas. best.pt es el mejor, no el último. `
            : 'Entrenamiento terminado. ')
            + 'Generando la revisión de predicciones.',
          finishedAt: new Date().toISOString()
        });
        this.log('info', `Entrenamiento listo: ${finalMessage.run}`);
        this.scheduleReview(status.category, taskFolder(status.category, status.task), finalMessage.run, status.config?.device);
      } else {
        publish({
          status: 'error',
          message: fatal || 'El entrenamiento no pudo terminar.',
          finishedAt: new Date().toISOString()
        });
      }
    });
    child.on('error', (err) => {
      this.hardware.stop();
      this.jobs.customTrainingProcess = null;
      publish({ status: 'error', message: `No se pudo iniciar Python: ${err.message}` });
    });
    return { status: 'started', run: runName, epochs: input.epochs };
  }

  cancel() {
    const child = this.jobs.customTrainingProcess;
    if (!child) throw serviceError('No hay entrenamiento en curso.', 404);
    const status = this.jobs.customTrainingStatus;
    status.status = 'cancelled';
    status.message = 'Entrenamiento cancelado.';
    status.finishedAt = new Date().toISOString();
    this.hardware.stop();
    killTree(child);
    this.jobs.customTrainingProcess = null;
    this.eventBus.emit('custom_training', {
      ...status,
      elapsedSeconds: elapsedSeconds(status.startedAt, status.finishedAt)
    });
    this.log('warn', 'Entrenamiento cancelado');
    return { status: 'cancelled' };
  }

  scheduleReview(category, task, runName, device) {
    if (!this.reviewRunner || !runName) return;
    try {
      this.reviewRunner.start(category, task, runName, { device: device || '0' });
      this.log('info', `Revisión de predicciones iniciada: ${runName}`);
    } catch (err) {
      this.log('error', `No se pudo generar la revisión: ${err.message}`);
    }
  }

  dismiss() {
    if (this.jobs.customTrainingProcess) throw serviceError('Hay un entrenamiento en curso.', 409);
    this.jobs.customTrainingStatus = null;
    this.eventBus.emit('custom_training', { status: 'idle' });
    return { status: 'idle' };
  }
}
