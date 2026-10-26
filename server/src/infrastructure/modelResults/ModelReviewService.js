import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { consumeJsonLines } from '../python/PythonRuntime.js';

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

export class ModelReviewService {
  constructor({ config, jobs, eventBus, trainingRuntime, modelResults, recordProcessLog }) {
    this.config = config;
    this.jobs = jobs;
    this.eventBus = eventBus;
    this.trainingRuntime = trainingRuntime;
    this.modelResults = modelResults;
    this.recordProcessLog = recordProcessLog;
  }

  getReview(category, task, runName) {
    const review = this.modelResults.review(category, task, runName);
    if (!review) throw serviceError('Entrenamiento no encontrado.', 404);
    const generating = this.jobs.reviewStatus;
    const same = generating
      && generating.category === category
      && generating.task === task
      && generating.run === runName;
    return { ...review, generating: same ? generating : null };
  }

  start(category, task, runName, { device = '0' } = {}) {
    if (this.jobs.reviewProcess) throw serviceError('Ya hay una revisión en curso.', 409);
    if (this.jobs.customTrainingProcess) {
      throw serviceError('Espera a que termine el entrenamiento para usar la GPU.', 409);
    }
    const entry = this.modelResults.findEntry(category, task);
    if (!entry || !/^[\w.-]+$/.test(runName)) throw serviceError('Entrenamiento no encontrado.', 404);
    const runDir = path.join(entry.directory, runName);
    const weights = path.join(runDir, 'weights', 'best.pt');
    const preview = this.modelResults.review(category, task, runName);
    if (!preview) throw serviceError('Entrenamiento no encontrado.', 404);
    if (!fs.existsSync(weights)) throw serviceError('Este run no tiene weights/best.pt.', 400);
    if (!preview.dataset || !fs.existsSync(preview.dataset)) {
      throw serviceError('No encontré el data.yaml de este entrenamiento.', 400);
    }
    if (!this.trainingRuntime.isAvailable()) {
      throw serviceError(`No se encontró el Python de revisión: ${this.config.trainingPython}`, 500);
    }

    const output = path.join(runDir, 'revision_etiquetas');
    fs.mkdirSync(output, { recursive: true });
    const status = {
      category,
      task,
      run: runName,
      status: 'starting',
      current: 0,
      total: 0,
      message: 'Comparando predicciones con las etiquetas…'
    };
    this.jobs.reviewStatus = status;
    const publish = (patch = {}) => {
      Object.assign(status, patch);
      this.eventBus.emit('model_review', { ...status });
    };
    publish({});

    const child = this.trainingRuntime.spawn([
      this.config.scripts.reviewPredictions,
      '--weights', weights,
      '--data', preview.dataset,
      '--output', output,
      '--imgsz', String(preview.imgsz || 640),
      '--device', String(device || '0')
    ], { shell: false });
    this.jobs.reviewProcess = child;

    let buffer = '';
    let fatal = '';
    child.stdout.on('data', (data) => {
      buffer = consumeJsonLines(data, buffer, (msg) => {
        if (msg.type === 'started') publish({ status: 'running', total: msg.total, message: `Revisando ${msg.total} imágenes…` });
        else if (msg.type === 'progress') {
          publish({
            status: 'running',
            current: msg.current,
            total: msg.total,
            message: `Revisando ${msg.current} de ${msg.total}`
          });
        } else if (msg.type === 'complete') {
          publish({
            status: 'completed',
            current: msg.images,
            total: msg.images,
            message: `Listo: ${msg.aciertos} aciertos, ${msg.noVistas} no vistas, ${msg.falsos} falsos.`
          });
        } else if (msg.type === 'fatal') {
          fatal = msg.error;
        }
      });
    });
    child.stderr.on('data', (data) => {
      try {
        this.recordProcessLog.execute({ source: 'revision', level: 'info', message: data.toString(), project: runName });
      } catch {
        /* ignore */
      }
    });
    child.on('close', (code) => {
      this.jobs.reviewProcess = null;
      if (code === 0 && status.status === 'completed') return;
      if (status.status === 'cancelled') return;
      publish({ status: 'error', message: fatal || 'No se pudo generar la revisión.' });
    });
    child.on('error', (err) => {
      this.jobs.reviewProcess = null;
      publish({ status: 'error', message: `No se pudo iniciar Python: ${err.message}` });
    });
    return { status: 'started' };
  }

  cancel() {
    const child = this.jobs.reviewProcess;
    if (!child) throw serviceError('No hay revisión en curso.', 404);
    this.jobs.reviewStatus.status = 'cancelled';
    this.jobs.reviewStatus.message = 'Revisión cancelada.';
    killTree(child);
    this.jobs.reviewProcess = null;
    this.eventBus.emit('model_review', { ...this.jobs.reviewStatus });
    return { status: 'cancelled' };
  }
}
