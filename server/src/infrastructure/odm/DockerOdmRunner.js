import chokidar from 'chokidar';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { ODM_QUALITY_PRESETS } from '../../domain/odm/OdmQuality.js';
import { sleep, stopDockerContainersForProject } from '../filesystem/DirectoryCleanup.js';

const PROCESS_STAGES = [
  { pattern: /running dataset stage/i, name: 'Dataset', progress: 2 },
  { pattern: /running split stage/i, name: 'Split', progress: 4 },
  { pattern: /running opensfm stage/i, name: 'OpenSFM', progress: 8 },
  { pattern: /extracting features/i, name: 'Extrayendo features', progress: 12 },
  { pattern: /matching features/i, name: 'Matching features', progress: 22 },
  { pattern: /creating tracks/i, name: 'Creando tracks', progress: 28 },
  { pattern: /reconstructing/i, name: 'Reconstruyendo', progress: 35 },
  { pattern: /running openmvs stage/i, name: 'OpenMVS (nube densa)', progress: 42 },
  { pattern: /densif/i, name: 'Densificando', progress: 48 },
  { pattern: /running filterpoints stage/i, name: 'Filtrando puntos', progress: 55 },
  { pattern: /running meshing stage/i, name: 'Generando malla', progress: 60 },
  { pattern: /running texturing stage/i, name: 'Texturizando', progress: 68 },
  { pattern: /running georeferencing stage/i, name: 'Georreferenciando', progress: 75 },
  { pattern: /running dem stage/i, name: 'Generando DEM (DSM/DTM)', progress: 82 },
  { pattern: /running orthophoto stage/i, name: 'Generando Ortomosaico', progress: 90 },
  { pattern: /running report stage/i, name: 'Generando reporte', progress: 95 }
];

export class DockerOdmRunner {
  constructor({ config, layout, jobs, eventBus, splitter }) {
    this.config = config;
    this.layout = layout;
    this.jobs = jobs;
    this.eventBus = eventBus;
    this.splitter = splitter;
  }

  start(projectName, qualityKey) {
    if (this.jobs.isProcessing) {
      const error = new Error('Ya hay un proceso en ejecución');
      error.status = 409;
      throw error;
    }

    this.jobs.currentProject = projectName;
    this.jobs.isProcessing = true;
    const projectPath = this.layout.projectPath(projectName);

    for (const dir of [
      'odm_dem', 'odm_filterpoints', 'odm_georeferencing', 'odm_meshing',
      'odm_orthophoto', 'odm_report', 'odm_texturing', 'odm_texturing_25d', 'opensfm'
    ]) {
      const target = path.join(projectPath, dir);
      if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
    }
    for (const file of ['benchmark.txt', 'cameras.json', 'images.json', 'img_list.txt', 'log.json', 'options.json']) {
      const target = path.join(projectPath, file);
      if (fs.existsSync(target)) fs.unlinkSync(target);
    }

    const preset = ODM_QUALITY_PRESETS[qualityKey];
    this.eventBus.emit('process', {
      status: 'starting',
      message: `Iniciando procesamiento (calidad: ${preset.label})...`
    });

    this.closeWatcher();
    this.jobs.projectWatcher = chokidar.watch(projectPath, {
      ignored: [/(^|[\\/])images[\\/]/, /node_modules/],
      persistent: true,
      ignoreInitial: true,
      depth: 3
    });
    this.jobs.projectWatcher.on('add', (filePath) => {
      const relative = path.relative(projectPath, filePath).replace(/\\/g, '/');
      this.eventBus.emit('file_created', { file: relative, isStats: relative.startsWith('opensfm/stats/') });
    });
    this.jobs.projectWatcher.on('addDir', (dirPath) => {
      const relative = path.relative(projectPath, dirPath).replace(/\\/g, '/');
      this.eventBus.emit('dir_created', { dir: relative });
    });

    const dockerArgs = [
      'run', '--rm',
      '-v', `${this.config.datasetsPath}:/datasets`,
      this.config.odmDockerImage,
      '--project-path', '/datasets', projectName,
      ...preset.odmArgs
    ];

    let lastProgress = 0;
    const parseProgress = (text) => {
      for (const stage of PROCESS_STAGES) {
        if (stage.pattern.test(text) && stage.progress > lastProgress) {
          lastProgress = stage.progress;
          this.eventBus.emit('progress', { percent: stage.progress, stage: stage.name });
          return;
        }
      }
      const percentMatch = text.match(/(\d+)%/);
      if (percentMatch) {
        const percent = Math.min(Math.max(parseInt(percentMatch[1], 10), lastProgress), 99);
        if (percent > lastProgress) {
          lastProgress = percent;
          this.eventBus.emit('progress', { percent, stage: null });
        }
      }
    };

    this.eventBus.emit('log', {
      message: `> docker ${dockerArgs.join(' ')}  (preset: ${qualityKey} — ${preset.label})`
    });

    this.jobs.odmProcess = spawn('docker', dockerArgs, { shell: true });
    this.jobs.odmProcess.stdout.on('data', (data) => {
      const text = data.toString();
      this.eventBus.emit('log', { message: text });
      parseProgress(text);
    });
    this.jobs.odmProcess.stderr.on('data', (data) => {
      const text = data.toString();
      this.eventBus.emit('log', { message: text });
      parseProgress(text);
    });
    this.jobs.odmProcess.on('close', (code) => {
      this.jobs.isProcessing = false;
      this.jobs.odmProcess = null;
      this.closeWatcher();
      if (code === 0) {
        this.eventBus.emit('progress', { percent: 100, stage: 'Completado. Generando polígonos...' });
        this.eventBus.emit('log', { message: '\n--- Proceso finalizado. Iniciando división en polígonos ---\n' });
        this.splitter.split(projectName, this.config.tiling.defaultTileSize, this.config.tiling.defaultTileFormat)
          .then(() => {
            this.eventBus.emit('progress', { percent: 100, stage: 'Todo completado' });
            this.eventBus.emit('process', { status: 'completed', message: 'Procesamiento y división en polígonos completados.' });
          })
          .catch((err) => {
            this.eventBus.emit('log', { message: `[Polígonos] Error: ${err.message}` });
            this.eventBus.emit('process', { status: 'completed', message: 'Proceso completado. Error al dividir polígonos.' });
          });
        return;
      }
      this.eventBus.emit('process', { status: 'error', message: `Proceso terminó con código: ${code}` });
    });
    this.jobs.odmProcess.on('error', (err) => {
      this.jobs.isProcessing = false;
      this.jobs.odmProcess = null;
      this.closeWatcher();
      this.eventBus.emit('process', { status: 'error', message: `Error al iniciar Docker: ${err.message}` });
    });

    return { status: 'started', project: projectName, quality: qualityKey };
  }

  async cancel() {
    if (!this.jobs.odmProcess) {
      const error = new Error('No hay proceso en ejecución');
      error.status = 404;
      throw error;
    }
    const projectName = this.jobs.currentProject;
    this.jobs.stop('odmProcess');
    this.closeWatcher();
    if (projectName) await stopDockerContainersForProject(projectName);
    this.eventBus.emit('process', { status: 'cancelled', message: 'Proceso cancelado por el usuario.' });
    return { status: 'cancelled' };
  }

  closeWatcher() {
    if (this.jobs.projectWatcher) {
      this.jobs.projectWatcher.close();
      this.jobs.projectWatcher = null;
    }
  }

  async stopProjectActivity(projectName) {
    if (this.jobs.odmProcess && (!this.jobs.currentProject || this.jobs.currentProject === projectName)) {
      this.jobs.stop('odmProcess');
      await stopDockerContainersForProject(projectName);
    }
    this.jobs.stopAllDetections();
    this.closeWatcher();
    await sleep(800);
  }
}
