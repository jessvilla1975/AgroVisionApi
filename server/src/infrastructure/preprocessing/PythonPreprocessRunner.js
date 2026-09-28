import fs from 'fs';
import path from 'path';
import { buildPreprocessSettings } from '../../domain/preprocessing/PreprocessSettings.js';
import { consumeJsonLines } from '../python/PythonRuntime.js';

export class PythonPreprocessRunner {
  constructor({ config, layout, jobs, eventBus, pythonRuntime, recordProcessLog }) {
    this.config = config;
    this.layout = layout;
    this.jobs = jobs;
    this.eventBus = eventBus;
    this.pythonRuntime = pythonRuntime;
    this.recordProcessLog = recordProcessLog;
  }

  log(level, message, project) {
    const text = String(message ?? '').replace(/\s+$/, '');
    if (!text) return;
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        this.recordProcessLog.execute({ source: 'preprocess', level, message: line, project });
      } catch (err) {
        console.error(`[preprocess] No se pudo persistir log: ${err.message}`);
      }
    }
  }

  start(projectName, body) {
    if (this.jobs.preprocessProcess) {
      const error = new Error('Ya hay un preprocesamiento en ejecución');
      error.status = 409;
      throw error;
    }
    if (!this.pythonRuntime.isAvailable()) {
      this.log('error', `Python no encontrado: ${this.config.detectionPython}`, projectName);
      const error = new Error('No se pudo iniciar el preprocesamiento.');
      error.status = 500;
      throw error;
    }

    const polyDir = this.layout.join(projectName, 'poligonos');
    const polyFiles = fs.existsSync(polyDir)
      ? fs.readdirSync(polyDir).filter((file) => this.config.tiling.polygonTilePattern.test(file))
      : [];
    if (polyFiles.length === 0) {
      const message = 'No hay polígonos para preprocesar. Genera polígonos primero.';
      this.log('warn', message, projectName);
      const error = new Error(message);
      error.status = 404;
      throw error;
    }

    let preprocDir;
    let configPath;
    try {
      preprocDir = this.layout.join(projectName, 'preprocesadas');
      if (fs.existsSync(preprocDir)) fs.rmSync(preprocDir, { recursive: true, force: true });
      fs.mkdirSync(preprocDir, { recursive: true });
      configPath = path.join(preprocDir, '_config.json');
      fs.writeFileSync(configPath, JSON.stringify(buildPreprocessSettings(body), null, 2));
    } catch (err) {
      this.log('error', `No se pudo preparar el directorio de preprocesadas: ${err.message}`, projectName);
      const error = new Error('No se pudo iniciar el preprocesamiento.');
      error.status = 500;
      throw error;
    }

    this.log('info', `Iniciando (${polyFiles.length} polígonos, python=${this.config.detectionPython})`, projectName);
    this.eventBus.emit('preprocess', { status: 'starting', message: 'Iniciando preprocesamiento...' });

    this.jobs.preprocessProcess = this.pythonRuntime.spawnScript(this.config.scripts.preprocess, [
      '--input', polyDir,
      '--output', preprocDir,
      '--config', configPath
    ]);

    let buffer = '';
    this.jobs.preprocessProcess.stdout.on('data', (data) => {
      buffer = consumeJsonLines(data, buffer, (msg) => {
        if (msg.type === 'started') {
          this.log('info', msg.message || `Procesando ${msg.total} imágenes...`, projectName);
          this.eventBus.emit('preprocess_progress', {
            current: 0,
            total: msg.total,
            filename: msg.message || 'Iniciando...'
          });
        } else if (msg.type === 'progress') {
          if (msg.phase === 'processing') {
            this.log('info', `${msg.current}/${msg.total} procesando ${msg.filename}`, projectName);
          }
          this.eventBus.emit('preprocess_progress', {
            current: msg.current,
            total: msg.total,
            filename: msg.filename,
            sizeMB: msg.sizeMB,
            phase: msg.phase
          });
          if (msg.sizeMB !== undefined) {
            this.eventBus.emit('preprocess_tile_created', {
              name: msg.filename,
              sizeMB: msg.sizeMB,
              index: msg.current,
              total: msg.total
            });
          }
        } else if (msg.type === 'complete') {
          this.log('info', `Completado: ${msg.count} imágenes, ${msg.errors || 0} errores`, projectName);
          this.eventBus.emit('preprocess_complete', { count: msg.count, errors: msg.errors });
        } else if (msg.type === 'error_file') {
          this.log('error', `Error ${msg.filename}: ${msg.error}`, projectName);
        } else if (msg.type === 'fatal') {
          this.log('error', msg.error, projectName);
        } else if (msg.type === 'raw') {
          this.log('info', msg.line, projectName);
        } else {
          this.log('info', JSON.stringify(msg), projectName);
        }
      });
    });

    this.jobs.preprocessProcess.stderr.on('data', (data) => {
      this.log('error', data.toString(), projectName);
    });
    this.jobs.preprocessProcess.on('close', (code) => {
      this.jobs.preprocessProcess = null;
      if (code === 0) {
        this.log('info', 'Preprocesamiento completado.', projectName);
        this.eventBus.emit('preprocess', { status: 'completed', message: 'Preprocesamiento completado.' });
        return;
      }
      this.log('error', `Falló con código ${code}`, projectName);
      this.eventBus.emit('preprocess', { status: 'error', message: 'No se pudo preprocesar las imágenes.' });
    });
    this.jobs.preprocessProcess.on('error', (err) => {
      this.jobs.preprocessProcess = null;
      this.log('error', `Error al iniciar Python (${this.config.detectionPython}): ${err.message}`, projectName);
      this.eventBus.emit('preprocess', { status: 'error', message: 'No se pudo preprocesar las imágenes.' });
    });

    return { status: 'started', count: polyFiles.length };
  }

  cancel(projectName) {
    if (!this.jobs.preprocessProcess) {
      const error = new Error('No hay preprocesamiento en ejecución');
      error.status = 404;
      throw error;
    }
    this.jobs.stop('preprocessProcess');
    this.log('warn', 'Preprocesamiento cancelado.', projectName);
    this.eventBus.emit('preprocess', { status: 'cancelled', message: 'Preprocesamiento cancelado.' });
    return { status: 'cancelled' };
  }

  listTiles(projectName) {
    const preprocDir = this.layout.join(projectName, 'preprocesadas');
    if (!fs.existsSync(preprocDir)) return [];
    return fs.readdirSync(preprocDir)
      .filter((file) => /\.(jpg|jpeg|png)$/i.test(file))
      .map((file) => {
        const stat = fs.statSync(path.join(preprocDir, file));
        return {
          name: file,
          size: stat.size,
          sizeMB: (stat.size / (1024 * 1024)).toFixed(2)
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}
