import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import ExifParser from 'exif-parser';
import chokidar from 'chokidar';
import sharp from 'sharp';
import pg from 'pg';
import { AuthenticateUser } from './src/application/auth/AuthenticateUser.js';
import { createContainer } from './src/bootstrap/createContainer.js';
import { PostgresUserRepository } from './src/infrastructure/auth/PostgresUserRepository.js';
import { createAuthRouter } from './src/interfaces/http/authRouter.js';
import { createDetectionCatalogRouter } from './src/interfaces/http/detectionCatalogRouter.js';
import { createProjectCatalogRouter } from './src/interfaces/http/projectCatalogRouter.js';

sharp.cache(false);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

const DATASETS_PATH = path.resolve('../datasets');
const PROJECT_ROOT = path.resolve(__dirname, '..');
const { modelCatalog, projectCatalog } = createContainer({
  projectRoot: PROJECT_ROOT,
  datasetsPath: DATASETS_PATH
});
const ODM_DOCKER_IMAGE = process.env.ODM_DOCKER_IMAGE || 'agrovision-local:v1.0.0';

/** Presetes ODM: claves válidas en POST /api/projects/:project/process body.quality */
const ODM_QUALITY_PRESETS = {
  alta: {
    label: 'Alta',
    odmArgs: [
      '--dsm', '--dtm',
      '--orthophoto-resolution', '2',
      '--pc-quality', 'high',
      '--feature-quality', 'high'
    ]
  },
  media: {
    label: 'Media',
    odmArgs: [
      '--dsm', '--dtm',
      '--orthophoto-resolution', '5',
      '--pc-quality', 'medium',
      '--feature-quality', 'medium'
    ]
  },
  rapida: {
    label: 'Rápida',
    /** Alineado con prueba manual ODM: solo acelera el pipeline del ortomosaico. */
    odmArgs: ['--fast-orthophoto']
  }
};

const PORT = 4000;
const STONES_MODEL_PATH = path.join(__dirname, 'models', 'stones', 'best.pt');
const DETECTION_PYTHON = process.env.DETECTION_PYTHON ||
  'python';
const STONES_PREPROCESS_CONFIG = {
  exposure: 0.75,
  contrast: 50,
  saturation: 100,
  intensity: 100,
  hue: 0,
  pipeline: 'piedras',
  outputFormat: 'jpeg',
  steps: {
    lab_l_after_piedras: false,
    otsu_after_lab: false,
  },
};
const DESPOBLACION_PREPROCESS_CONFIG = {
  exposure: 0.75,
  contrast: 0,
  saturation: 100,
  intensity: 100,
  hue: 0,
  pipeline: 'despoblacion',
  outputFormat: 'jpeg',
  steps: {},
};
const {
  DB_HOST = 'localhost',
  DB_PORT = '5432',
  DB_NAME = 'agrovision',
  DB_USER = 'agrovision_user',
  DB_PASSWORD = 'agrovision_pass'
} = process.env;

const pool = new pg.Pool({
  host: DB_HOST,
  port: Number(DB_PORT),
  database: DB_NAME,
  user: DB_USER,
  password: DB_PASSWORD
});
const userRepository = new PostgresUserRepository(pool);
const authenticateUser = new AuthenticateUser(userRepository);

app.use(cors());
app.use(express.json());
app.use('/api/auth', createAuthRouter(authenticateUser));

// --- State ---
let currentProject = null;
let odmProcess = null;
let isProcessing = false;
let projectWatcher = null;
let preprocessProcess = null;
let stonesDetectionProcess = null;
let despoblacionDetectionProcess = null;
let modelDetectionProcess = null;
const deletingProjects = new Set();
const pendingDeletions = new Map();

app.use('/api/detection', createDetectionCatalogRouter(modelCatalog));
app.use('/api/projects', createProjectCatalogRouter(
  projectCatalog,
  (projectName) => { currentProject = projectName; },
  (previousName, nextName) => {
    if (currentProject === previousName) currentProject = nextName;
  },
  async (previousName) => {
    if (currentProject !== previousName) return;
    await stopProjectActivity(previousName);
    sharp.cache(false);
  }
));

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function closeProjectWatcher() {
  if (projectWatcher) {
    projectWatcher.close();
    projectWatcher = null;
  }
}

function clearReadonlyRecursive(targetPath) {
  if (!fs.existsSync(targetPath)) return;
  try {
    const mode = fs.statSync(targetPath).isDirectory() ? 0o777 : 0o666;
    fs.chmodSync(targetPath, mode);
  } catch { /* ignore */ }
  if (!fs.statSync(targetPath).isDirectory()) return;
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    clearReadonlyRecursive(path.join(targetPath, entry.name));
  }
}

function removeDirWindows(dirPath) {
  return new Promise((resolve, reject) => {
    const proc = spawn('cmd.exe', ['/d', '/s', '/c', `rd /s /q "${dirPath}"`]);
    proc.on('close', () => {
      if (!fs.existsSync(dirPath)) resolve();
      else reject(new Error('No se pudo eliminar con rd /s /q'));
    });
    proc.on('error', reject);
  });
}

async function removeDirRobust(dirPath, retries = 8) {
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      if (!fs.existsSync(dirPath)) return;
      sharp.cache(false);
      clearReadonlyRecursive(dirPath);
      fs.rmSync(dirPath, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
      return;
    } catch (err) {
      if (attempt === retries - 1) break;
      await sleep(600 * (attempt + 1));
    }
  }

  if (process.platform === 'win32' && fs.existsSync(dirPath)) {
    try {
      sharp.cache(false);
      clearReadonlyRecursive(dirPath);
      await removeDirWindows(dirPath);
      return;
    } catch { /* fall through */ }
  }

  if (fs.existsSync(dirPath)) {
    throw new Error(fs.statSync(dirPath).isDirectory()
      ? `No se pudo eliminar la carpeta ${dirPath}`
      : `No se pudo eliminar ${dirPath}`);
  }
}

function scheduleDeferredDeletion(dirPath, project) {
  if (pendingDeletions.has(dirPath)) return;
  const task = { attempts: 0, project, dirPath };
  pendingDeletions.set(dirPath, task);

  const interval = setInterval(async () => {
    task.attempts += 1;
    try {
      await removeDirRobust(dirPath, 4);
      pendingDeletions.delete(dirPath);
      deletingProjects.delete(project);
      if (currentProject === project) currentProject = null;
      clearInterval(interval);
      broadcast('project_deleted', { project });
    } catch {
      if (task.attempts >= 20) {
        pendingDeletions.delete(dirPath);
        deletingProjects.delete(project);
        clearInterval(interval);
      }
    }
  }, 2000);
}

async function cleanupPendingDeletionsOnStartup() {
  if (!fs.existsSync(DATASETS_PATH)) return;
  for (const entry of fs.readdirSync(DATASETS_PATH, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.includes('.__deleting_')) continue;
    const dirPath = path.join(DATASETS_PATH, entry.name);
    try {
      await removeDirRobust(dirPath, 4);
    } catch { /* retry on next boot */ }
  }
}

function stopDockerContainersForProject(projectName) {
  return new Promise((resolve) => {
    const proc = spawn('docker', ['ps', '--format', '{{.ID}}\t{{.Command}}'], { shell: true });
    let output = '';
    proc.stdout.on('data', (data) => { output += data; });
    proc.on('close', () => {
      const needle = projectName.toLowerCase();
      const ids = output.split('\n')
        .filter((line) => line.toLowerCase().includes(needle))
        .map((line) => line.split('\t')[0]?.trim())
        .filter(Boolean);
      if (!ids.length) return resolve();
      const stop = spawn('docker', ['stop', ...ids], { shell: true });
      stop.on('close', () => resolve());
      stop.on('error', () => resolve());
    });
    proc.on('error', () => resolve());
  });
}

async function stopProjectActivity(projectName) {
  if (odmProcess && (!currentProject || currentProject === projectName)) {
    odmProcess.kill('SIGTERM');
    odmProcess = null;
    isProcessing = false;
    await stopDockerContainersForProject(projectName);
  }

  if (preprocessProcess) {
    preprocessProcess.kill('SIGTERM');
    preprocessProcess = null;
  }
  if (stonesDetectionProcess) {
    stonesDetectionProcess.kill('SIGTERM');
    stonesDetectionProcess = null;
  }
  if (despoblacionDetectionProcess) {
    despoblacionDetectionProcess.kill('SIGTERM');
    despoblacionDetectionProcess = null;
  }
  if (modelDetectionProcess) {
    modelDetectionProcess.kill('SIGTERM');
    modelDetectionProcess = null;
  }

  closeProjectWatcher();
  await sleep(800);
}

function broadcast(type, data) {
  const msg = JSON.stringify({ type, ...data });
  wss.clients.forEach(c => { if (c.readyState === 1) c.send(msg); });
}

// --- Upload photos ---
function getProjectPath(projectName) {
  return path.join(DATASETS_PATH, projectName);
}

function resolveOrthophotoPath(projectName) {
  const orthophotoDir = path.join(DATASETS_PATH, projectName, 'odm_orthophoto');
  const candidates = [
    'odm_orthophoto.original.tif',
    'odm_orthophoto.tif'
  ];

  for (const name of candidates) {
    const fullPath = path.join(orthophotoDir, name);
    if (fs.existsSync(fullPath)) return fullPath;
  }

  return path.join(orthophotoDir, candidates[0]);
}

function hasDetectionPython() {
  const looksLikePath = path.isAbsolute(DETECTION_PYTHON) ||
    DETECTION_PYTHON.includes('/') ||
    DETECTION_PYTHON.includes('\\');
  return !looksLikePath || fs.existsSync(DETECTION_PYTHON);
}

/**
 * Nube de puntos “principal” de ODM (la que se usa en GIS / descarga típica):
 * 1) odm_georeferencing/odm_georeferenced_model.laz — modelo georreferenciado final
 * 2) mismo en .las si existe
 * 3) odm_filterpoints/point_cloud.ply — nube filtrada intermedia (muy densa; solo fallback)
 * 4) nube densa OpenMVS (si aún no hay georreferenciación)
 */
function resolvePointCloudPath(projectName) {
  const projectDir = path.join(DATASETS_PATH, projectName);
  const candidates = [
    path.join(projectDir, 'odm_georeferencing', 'odm_georeferenced_model.laz'),
    path.join(projectDir, 'odm_georeferencing', 'odm_georeferenced_model.las'),
    path.join(projectDir, 'odm_filterpoints', 'point_cloud.ply'),
    path.join(projectDir, 'odm_filterpoints', 'point_cloud.laz'),
    path.join(projectDir, 'odm_filterpoints', 'point_cloud.las'),
    path.join(projectDir, 'opensfm', 'undistorted', 'openmvs', 'scene_dense_dense_filtered.ply'),
    path.join(projectDir, 'opensfm', 'undistorted', 'openmvs', 'scene_dense.ply'),
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/** Etiquetas de producto (sin rutas ni nombres de archivo internos). */
function describePointCloudSource(absPath) {
  const norm = absPath.replace(/\\/g, '/').toLowerCase();
  if (norm.includes('/odm_georeferencing/') && norm.includes('georeferenced_model')) {
    return { displayTitle: 'Modelo georreferenciado' };
  }
  if (norm.includes('/odm_filterpoints/') && norm.includes('point_cloud')) {
    return { displayTitle: 'Nube de puntos filtrada' };
  }
  if (norm.includes('/openmvs/') && norm.includes('scene_dense_dense_filtered')) {
    return { displayTitle: 'Reconstrucción densa (filtrada)' };
  }
  if (norm.includes('/openmvs/') && norm.includes('scene_dense')) {
    return { displayTitle: 'Reconstrucción densa' };
  }
  return { displayTitle: 'Nube de puntos' };
}

app.param('project', (req, res, next, project) => {
  if (deletingProjects.has(project) && req.method !== 'DELETE') {
    return res.status(409).json({ error: 'Proyecto en proceso de eliminación' });
  }
  next();
});

app.delete('/api/projects/:project', async (req, res) => {
  const { project } = req.params;
  if (!project) return res.status(400).json({ error: 'Nombre de proyecto requerido' });
  const projectDir = getProjectPath(project);
  if (!fs.existsSync(projectDir)) return res.status(404).json({ error: 'Proyecto no encontrado' });

  deletingProjects.add(project);
  if (currentProject === project) currentProject = null;

  try {
    await stopProjectActivity(project);
    sharp.cache(false);
    await sleep(500);
    await removeDirRobust(projectDir);
    deletingProjects.delete(project);
    res.json({ ok: true, project });
  } catch (err) {
    scheduleDeferredDeletion(projectDir, project);
    res.json({
      ok: true,
      project,
      pending: true,
      message: 'El proyecto se eliminará en unos segundos cuando el servidor libere los archivos.'
    });
  }
});

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const projectName = req.params.project;
    const dest = path.join(DATASETS_PATH, projectName, 'images');
    fs.mkdirSync(dest, { recursive: true });
    cb(null, dest);
  },
  filename: (_req, file, cb) => cb(null, file.originalname)
});
const UPLOAD_MAX_FILES = 5000;
const upload = multer({ storage, limits: { fileSize: 200 * 1024 * 1024 } });
const orthophotoStorage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const dest = path.join(DATASETS_PATH, req.params.project, 'odm_orthophoto');
    fs.mkdirSync(dest, { recursive: true });
    cb(null, dest);
  },
  filename: (_req, _file, cb) => cb(null, 'odm_orthophoto.original.tif')
});
const orthophotoUpload = multer({
  storage: orthophotoStorage,
  limits: { files: 1, fileSize: 10 * 1024 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const valid = /\.(tif|tiff)$/i.test(file.originalname);
    cb(valid ? null : new Error('El ortomosaico debe ser un archivo GeoTIFF (.tif o .tiff)'), valid);
  }
});

app.post('/api/projects/:project/upload', upload.array('photos', UPLOAD_MAX_FILES), async (req, res) => {
  const projectName = req.params.project;
  currentProject = projectName;
  const results = [];

  for (const file of req.files) {
    try {
      const buffer = fs.readFileSync(file.path);
      const parser = ExifParser.create(buffer);
      const exif = parser.parse();
      const gps = exif.tags;
      if (gps.GPSLatitude != null && gps.GPSLongitude != null) {
        results.push({
          name: file.originalname,
          lat: gps.GPSLatitude,
          lng: gps.GPSLongitude,
          alt: gps.GPSAltitude || 0
        });
      } else {
        results.push({ name: file.originalname, lat: null, lng: null, alt: null });
      }
    } catch {
      results.push({ name: file.originalname, lat: null, lng: null, alt: null });
    }
  }

  res.json({ uploaded: req.files.length, photos: results });
});

app.post('/api/projects/:project/orthophoto', orthophotoUpload.single('orthophoto'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Selecciona un ortomosaico GeoTIFF' });

  const projectName = req.params.project;
  currentProject = projectName;
  const projectDir = getProjectPath(projectName);

  try {
    for (const relativeDir of [
      '.preview',
      'poligonos',
      'preprocesadas',
      'preprocesadas_despoblacion',
      'detecciones_piedras',
      'detecciones_modelo',
      'deteccion_despoblacion'
    ]) {
      const dir = path.join(projectDir, relativeDir);
      if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    }

    const metadata = await sharp(req.file.path).metadata();
    if (!metadata.width || !metadata.height) {
      throw new Error('No se pudo leer el ortomosaico');
    }

    const tiles = await splitOrthomosaic(projectName, DEFAULT_TILE_SIZE);
    broadcast('orthophoto_uploaded', { project: projectName, tiles: tiles.length });
    return res.json({
      ok: true,
      filename: req.file.originalname,
      width: metadata.width,
      height: metadata.height,
      tiles: tiles.length
    });
  } catch (error) {
    if (fs.existsSync(req.file.path)) fs.rmSync(req.file.path, { force: true });
    return res.status(400).json({ error: error.message || 'No se pudo procesar el ortomosaico' });
  }
});

app.post('/api/projects/:project/ensure-polygons', async (req, res) => {
  const projectName = req.params.project;
  const orthoPath = resolveOrthophotoPath(projectName);
  const polyDir = path.join(DATASETS_PATH, projectName, 'poligonos');
  const hasOrtho = fs.existsSync(orthoPath);
  const hasPolygons = fs.existsSync(polyDir) &&
    fs.readdirSync(polyDir).filter(f => isPolygonTileFile(f)).length > 0;

  if (hasOrtho && !hasPolygons) {
    try {
      const tiles = await splitOrthomosaic(projectName, DEFAULT_TILE_SIZE);
      return res.json({ generated: true, count: tiles?.length ?? 0 });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }
  res.json({ generated: false, reason: hasPolygons ? 'already_exists' : 'no_orthophoto' });
});

app.get('/api/projects/:project/photos', (req, res) => {
  const projectName = req.params.project;
  const imagesDir = path.join(DATASETS_PATH, projectName, 'images');
  if (!fs.existsSync(imagesDir)) return res.json([]);

  const files = fs.readdirSync(imagesDir).filter(f => /\.(jpg|jpeg|png|tif|tiff)$/i.test(f));
  const results = [];

  for (const fname of files) {
    try {
      const buffer = fs.readFileSync(path.join(imagesDir, fname));
      const parser = ExifParser.create(buffer);
      const exif = parser.parse();
      const gps = exif.tags;
      results.push({
        name: fname,
        lat: gps.GPSLatitude ?? null,
        lng: gps.GPSLongitude ?? null,
        alt: gps.GPSAltitude ?? null
      });
    } catch {
      results.push({ name: fname, lat: null, lng: null, alt: null });
    }
  }

  res.json(results);
});

app.get('/api/projects/:project/images/:filename', (req, res) => {
  const filePath = path.join(DATASETS_PATH, req.params.project, 'images', req.params.filename);
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.set('Cache-Control', 'no-store');
  res.sendFile(filePath);
});

// --- Process photogrammetry ---
app.get('/api/process/quality-presets', (_req, res) => {
  res.json({
    presets: Object.entries(ODM_QUALITY_PRESETS).map(([id, p]) => ({ id, label: p.label }))
  });
});

app.post('/api/projects/:project/process', (req, res) => {
  if (isProcessing) return res.status(409).json({ error: 'Ya hay un proceso en ejecución' });

  const projectName = req.params.project;
  const qualityFromBody = req.body && typeof req.body.quality === 'string' ? req.body.quality.trim().toLowerCase() : '';
  const qualityFromQuery = typeof req.query.quality === 'string' ? req.query.quality.trim().toLowerCase() : '';
  const fromClient = qualityFromBody || qualityFromQuery;
  const qualityKey = ODM_QUALITY_PRESETS[fromClient] ? fromClient : 'alta';
  if (fromClient && !ODM_QUALITY_PRESETS[fromClient]) {
    return res.status(400).json({
      error: 'Calidad no válida',
      valid: Object.keys(ODM_QUALITY_PRESETS)
    });
  }

  currentProject = projectName;
  isProcessing = true;

  const projectPath = getProjectPath(projectName);

  // Clean previous outputs (but keep images)
  const dirsToClean = [
    'odm_dem', 'odm_filterpoints', 'odm_georeferencing', 'odm_meshing',
    'odm_orthophoto', 'odm_report', 'odm_texturing', 'odm_texturing_25d', 'opensfm'
  ];
  for (const dir of dirsToClean) {
    const p = path.join(projectPath, dir);
    if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
  }
  for (const f of ['benchmark.txt', 'cameras.json', 'images.json', 'img_list.txt', 'log.json', 'options.json']) {
    const fp = path.join(projectPath, f);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  }

  const preset = ODM_QUALITY_PRESETS[qualityKey];
  broadcast('process', {
    status: 'starting',
    message: `Iniciando procesamiento (calidad: ${preset.label})...`
  });

  closeProjectWatcher();
  projectWatcher = chokidar.watch(projectPath, {
    ignored: [/(^|[\/\\])images[\/\\]/, /node_modules/],
    persistent: true,
    ignoreInitial: true,
    depth: 3
  });
  projectWatcher.on('add', (filePath) => {
    const relative = path.relative(projectPath, filePath).replace(/\\/g, '/');
    broadcast('file_created', { file: relative, isStats: relative.startsWith('opensfm/stats/') });
  });
  projectWatcher.on('addDir', (dirPath) => {
    const relative = path.relative(projectPath, dirPath).replace(/\\/g, '/');
    broadcast('dir_created', { dir: relative });
  });

  const dockerArgs = [
    'run', '--rm',
    '-v', `${DATASETS_PATH}:/datasets`,
    ODM_DOCKER_IMAGE,
    '--project-path', '/datasets', projectName,
    ...preset.odmArgs
  ];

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
    { pattern: /running report stage/i, name: 'Generando reporte', progress: 95 },
  ];

  let lastProgress = 0;

  function parseProgress(text) {
    for (const stage of PROCESS_STAGES) {
      if (stage.pattern.test(text) && stage.progress > lastProgress) {
        lastProgress = stage.progress;
        broadcast('progress', { percent: stage.progress, stage: stage.name });
        return;
      }
    }
    const percentMatch = text.match(/(\d+)%/);
    if (percentMatch) {
      const p = Math.min(Math.max(parseInt(percentMatch[1], 10), lastProgress), 99);
      if (p > lastProgress) {
        lastProgress = p;
        broadcast('progress', { percent: p, stage: null });
      }
    }
  }

  broadcast('log', {
    message: `> docker ${dockerArgs.join(' ')}  (preset: ${qualityKey} — ${preset.label})`
  });

  odmProcess = spawn('docker', dockerArgs, { shell: true });

  odmProcess.stdout.on('data', (data) => {
    const text = data.toString();
    broadcast('log', { message: text });
    parseProgress(text);
  });

  odmProcess.stderr.on('data', (data) => {
    const text = data.toString();
    broadcast('log', { message: text });
    parseProgress(text);
  });

  odmProcess.on('close', (code) => {
    isProcessing = false;
    odmProcess = null;
    closeProjectWatcher();

    if (code === 0) {
      broadcast('progress', { percent: 100, stage: 'Completado. Generando polígonos...' });
      broadcast('log', { message: '\n--- Proceso finalizado. Iniciando división en polígonos ---\n' });
      splitOrthomosaic(projectName).then(() => {
        broadcast('progress', { percent: 100, stage: 'Todo completado' });
        broadcast('process', { status: 'completed', message: 'Procesamiento y división en polígonos completados.' });
      }).catch((err) => {
        broadcast('log', { message: `[Polígonos] Error: ${err.message}` });
        broadcast('process', { status: 'completed', message: 'Proceso completado. Error al dividir polígonos.' });
      });
    } else {
      broadcast('process', { status: 'error', message: `Proceso terminó con código: ${code}` });
    }
  });

  odmProcess.on('error', (err) => {
    isProcessing = false;
    odmProcess = null;
    closeProjectWatcher();
    broadcast('process', { status: 'error', message: `Error al iniciar Docker: ${err.message}` });
  });

  res.json({ status: 'started', project: projectName, quality: qualityKey });
});

app.post('/api/process/cancel', async (_req, res) => {
  if (odmProcess) {
    const projectName = currentProject;
    odmProcess.kill('SIGTERM');
    odmProcess = null;
    isProcessing = false;
    closeProjectWatcher();
    if (projectName) await stopDockerContainersForProject(projectName);
    broadcast('process', { status: 'cancelled', message: 'Proceso cancelado por el usuario.' });
    res.json({ status: 'cancelled' });
  } else {
    res.status(404).json({ error: 'No hay proceso en ejecución' });
  }
});

app.get('/api/process/status', (_req, res) => {
  res.json({ isProcessing, project: currentProject });
});

// --- Stats & results ---
app.get('/api/projects/:project/stats', (req, res) => {
  const statsDir = path.join(DATASETS_PATH, req.params.project, 'opensfm', 'stats');
  if (!fs.existsSync(statsDir)) return res.json({ files: [], stats: null });

  const files = fs.readdirSync(statsDir).filter(f => !f.endsWith('.aux.xml'));
  let stats = null;
  const statsFile = path.join(statsDir, 'stats.json');
  if (fs.existsSync(statsFile)) {
    stats = JSON.parse(fs.readFileSync(statsFile, 'utf-8'));
  }
  res.json({ files, stats });
});

app.get('/api/projects/:project/stats/:filename', (req, res) => {
  const filePath = path.join(DATASETS_PATH, req.params.project, 'opensfm', 'stats', req.params.filename);
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.sendFile(filePath);
});

app.get('/api/projects/:project/files', (req, res) => {
  const projectDir = getProjectPath(req.params.project);
  if (!fs.existsSync(projectDir)) return res.json([]);

  const result = [];
  const entries = fs.readdirSync(projectDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'images') continue;
    if (entry.isDirectory()) {
      const subFiles = fs.readdirSync(path.join(projectDir, entry.name));
      result.push({ dir: entry.name, files: subFiles });
    } else {
      result.push({ dir: '.', files: [entry.name] });
    }
  }
  res.json(result);
});

app.get('/api/projects/:project/orthophoto', (req, res) => {
  const orthoPath = resolveOrthophotoPath(req.params.project);
  if (!fs.existsSync(orthoPath)) return res.status(404).json({ error: 'Ortomosaico no encontrado' });
  res.download(orthoPath, `${req.params.project}_ortomosaico.tif`);
});

async function ensureOrthophotoPreview(projectName) {
  const orthoPath = resolveOrthophotoPath(projectName);
  if (!fs.existsSync(orthoPath)) throw new Error('Ortomosaico no encontrado');

  const previewDir = path.join(DATASETS_PATH, projectName, '.preview');
  // PNG lossless — hasta 8192 px (límite de textura WebGL)
  const previewPath = path.join(previewDir, 'orthophoto_preview.png');
  fs.mkdirSync(previewDir, { recursive: true });

  const shouldRegenerate =
    !fs.existsSync(previewPath) ||
    fs.statSync(previewPath).mtimeMs < fs.statSync(orthoPath).mtimeMs;

  if (shouldRegenerate) {
    const meta = await sharp(orthoPath).metadata();
    const maxDim = 8192;
    const needsResize = meta.width > maxDim || meta.height > maxDim;
    const pipeline = sharp(orthoPath);
    if (needsResize) {
      pipeline.resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true });
    }
    // compressionLevel 1 = lossless PNG, velocidad máxima (calidad no varía en PNG)
    await pipeline.png({ compressionLevel: 1 }).toFile(previewPath);
  }
  return previewPath;
}

app.get('/api/projects/:project/orthophoto/preview', async (req, res) => {
  try {
    const previewPath = await ensureOrthophotoPreview(req.params.project);
    res.set('Cache-Control', 'no-store');
    return res.sendFile(previewPath);
  } catch (err) {
    return res.status(500).json({ error: `No se pudo generar preview: ${err.message}` });
  }
});

app.get('/api/projects/:project/orthophoto/overlay', async (req, res) => {
  try {
    const projectName = req.params.project;
    const orthoPath = resolveOrthophotoPath(projectName);
    if (!fs.existsSync(orthoPath)) return res.status(404).json({ error: 'Ortomosaico no encontrado' });

    const previewDir = path.join(DATASETS_PATH, projectName, '.preview');
    const cachePath = path.join(previewDir, 'orthophoto_overlay.json');
    fs.mkdirSync(previewDir, { recursive: true });

    const orthoMtime = fs.statSync(orthoPath).mtimeMs;
    if (fs.existsSync(cachePath)) {
      const cached = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
      if (cached?.sourceMtimeMs >= orthoMtime && Array.isArray(cached?.bounds)) {
        return res.json({ bounds: cached.bounds });
      }
    }

    const scriptPath = path.join(__dirname, 'orthophoto_bounds.py');
    const py = spawn('python', [scriptPath, orthoPath], { shell: true });
    let pyOut = '';
    let pyErr = '';

    const bounds = await new Promise((resolve, reject) => {
      py.stdout.on('data', (d) => { pyOut += d.toString(); });
      py.stderr.on('data', (d) => { pyErr += d.toString(); });
      py.on('error', reject);
      py.on('close', (code) => {
        if (code !== 0) {
          return reject(new Error(pyErr || pyOut || `Python exited with code ${code}`));
        }
        try {
          const parsed = JSON.parse(pyOut);
          if (!Array.isArray(parsed?.bounds)) {
            return reject(new Error(parsed?.error || 'No se pudo leer bounds del ortomosaico'));
          }
          resolve(parsed.bounds);
        } catch {
          reject(new Error('Respuesta inválida al leer georreferencia'));
        }
      });
    });

    fs.writeFileSync(cachePath, JSON.stringify({
      sourceMtimeMs: orthoMtime,
      bounds
    }, null, 2));

    return res.json({ bounds });
  } catch (err) {
    return res.status(500).json({
      error: `No se pudo preparar overlay georreferenciado: ${err.message}`
    });
  }
});

app.get('/api/projects/:project/pointcloud/info', (req, res) => {
  const projectName = req.params.project;
  const pointCloudPath = resolvePointCloudPath(projectName);
  if (!pointCloudPath) return res.status(404).json({ error: 'Nube de puntos no encontrada' });

  const { displayTitle } = describePointCloudSource(pointCloudPath);
  return res.json({ displayTitle });
});

app.get('/api/projects/:project/pointcloud/preview', async (req, res) => {
  try {
    const projectName = req.params.project;
    const pointCloudPath = resolvePointCloudPath(projectName);
    if (!pointCloudPath) return res.status(404).json({ error: 'Nube de puntos no encontrada' });

    const previewDir = path.join(DATASETS_PATH, projectName, '.preview');
    const previewPath = path.join(previewDir, 'pointcloud_view.png');
    const metaPath = path.join(previewDir, 'pointcloud_view_meta.json');
    fs.mkdirSync(previewDir, { recursive: true });

    const cloudMtime = fs.statSync(pointCloudPath).mtimeMs;
    let shouldRegenerate = !fs.existsSync(previewPath);
    if (!fs.existsSync(metaPath)) {
      shouldRegenerate = true;
    } else {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
        if (
          meta.sourcePath !== pointCloudPath ||
          Number(meta.sourceMtimeMs) !== cloudMtime
        ) {
          shouldRegenerate = true;
        }
      } catch {
        shouldRegenerate = true;
      }
    }

    if (shouldRegenerate) {
      const scriptPath = path.join(__dirname, 'pointcloud_preview.py');
      const py = spawn('python', [scriptPath, pointCloudPath, previewPath], { shell: true });
      let pyOut = '';
      let pyErr = '';

      await new Promise((resolve, reject) => {
        py.stdout.on('data', (d) => { pyOut += d.toString(); });
        py.stderr.on('data', (d) => { pyErr += d.toString(); });
        py.on('error', reject);
        py.on('close', (code) => {
          if (code === 0) return resolve();
          reject(new Error(pyErr || pyOut || `Python exited with code ${code}`));
        });
      });

      fs.writeFileSync(metaPath, JSON.stringify({
        sourcePath: pointCloudPath,
        sourceMtimeMs: cloudMtime
      }, null, 2));
    }

    res.set('Cache-Control', 'no-store');
    return res.sendFile(previewPath);
  } catch (err) {
    return res.status(500).json({ error: `No se pudo generar preview de nube de puntos: ${err.message}` });
  }
});

const POINTCLOUD_SAMPLE_MAX = 200_000;

app.get('/api/projects/:project/pointcloud/sample', async (req, res) => {
  try {
    const projectName = req.params.project;
    const pointCloudPath = resolvePointCloudPath(projectName);
    if (!pointCloudPath) return res.status(404).json({ error: 'Nube de puntos no encontrada' });

    const previewDir = path.join(DATASETS_PATH, projectName, '.preview');
    const binPath = path.join(previewDir, 'pointcloud_sample_v2.bin');
    const metaPath = path.join(previewDir, 'pointcloud_sample_v2_meta.json');
    fs.mkdirSync(previewDir, { recursive: true });

    const cloudMtime = fs.statSync(pointCloudPath).mtimeMs;
    let shouldRegenerate = !fs.existsSync(binPath);
    if (!fs.existsSync(metaPath)) {
      shouldRegenerate = true;
    } else {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
        if (
          meta.sourcePath !== pointCloudPath ||
          Number(meta.sourceMtimeMs) !== cloudMtime ||
          Number(meta.maxPoints) !== POINTCLOUD_SAMPLE_MAX
        ) {
          shouldRegenerate = true;
        }
      } catch {
        shouldRegenerate = true;
      }
    }

    if (shouldRegenerate) {
      const scriptPath = path.join(__dirname, 'pointcloud_export_sample.py');
      const py = spawn('python', [
        scriptPath,
        pointCloudPath,
        binPath,
        String(POINTCLOUD_SAMPLE_MAX)
      ], { shell: true });
      let pyOut = '';
      let pyErr = '';
      await new Promise((resolve, reject) => {
        py.stdout.on('data', (d) => { pyOut += d.toString(); });
        py.stderr.on('data', (d) => { pyErr += d.toString(); });
        py.on('error', reject);
        py.on('close', (code) => {
          if (code === 0) return resolve();
          reject(new Error(pyErr || pyOut || `Python exited with code ${code}`));
        });
      });

      fs.writeFileSync(metaPath, JSON.stringify({
        sourcePath: pointCloudPath,
        sourceMtimeMs: cloudMtime,
        maxPoints: POINTCLOUD_SAMPLE_MAX
      }, null, 2));
    }

    res.set('Content-Type', 'application/octet-stream');
    res.set('Cache-Control', 'no-store');
    return res.sendFile(binPath);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get('/api/projects/:project/report', (req, res) => {
  const reportPath = path.join(DATASETS_PATH, req.params.project, 'odm_report', 'report.pdf');
  if (!fs.existsSync(reportPath)) return res.status(404).json({ error: 'Reporte no encontrado' });
  res.download(reportPath, `${req.params.project}_report.pdf`);
});

app.get('/api/projects/:project/dsm', (req, res) => {
  const dsmPath = path.join(DATASETS_PATH, req.params.project, 'odm_dem', 'dsm.tif');
  if (!fs.existsSync(dsmPath)) return res.status(404).json({ error: 'DSM no encontrado' });
  res.download(dsmPath, `${req.params.project}_dsm.tif`);
});

app.get('/api/projects/:project/dtm', (req, res) => {
  const dtmPath = path.join(DATASETS_PATH, req.params.project, 'odm_dem', 'dtm.original.tif');
  if (!fs.existsSync(dtmPath)) return res.status(404).json({ error: 'DTM no encontrado' });
  res.download(dtmPath, `${req.params.project}_dtm.tif`);
});

// --- Split orthomosaic into JPG tiles for Roboflow ---
const MAX_TILE_BYTES = 20 * 1024 * 1024; // 20MB (referencia Roboflow; no se usa como límite duro)
const DEFAULT_TILE_SIZE = 2048; // px — mayor resolución por tile (menos pérdida vs ortomosaico)
const DEFAULT_TILE_FORMAT = 'png'; // png = sin pérdida; jpeg = máxima calidad JPEG
const MIN_CONTENT_RATIO = 0.05; // discard tiles with <5% real content (rest is black/transparent)
const POLYGON_TILE_RE = /\.(jpg|jpeg|png)$/i;

function isPolygonTileFile(name) {
  return POLYGON_TILE_RE.test(name);
}

async function writePolygonTile(sharpInstance, tilePath, tileFormat) {
  if (tileFormat === 'jpeg') {
    await sharpInstance
      .jpeg({ quality: 100, chromaSubsampling: '4:4:4', mozjpeg: true })
      .toFile(tilePath);
  } else {
    await sharpInstance
      .png({ compressionLevel: 1, palette: false })
      .toFile(tilePath);
  }
}

async function splitOrthomosaic(projectName, tileSize = DEFAULT_TILE_SIZE, tileFormat = DEFAULT_TILE_FORMAT) {
  const orthoPath = resolveOrthophotoPath(projectName);
  if (!fs.existsSync(orthoPath)) {
    broadcast('log', { message: '[Polígonos] Ortomosaico no encontrado, omitiendo división.' });
    return [];
  }

  const polyDir = path.join(DATASETS_PATH, projectName, 'poligonos');
  if (fs.existsSync(polyDir)) fs.rmSync(polyDir, { recursive: true, force: true });
  fs.mkdirSync(polyDir, { recursive: true });

  broadcast('progress', { percent: 100, stage: 'Dividiendo ortomosaico en polígonos...' });
  broadcast('log', { message: '[Polígonos] Leyendo metadatos del ortomosaico...' });

  const metadata = await sharp(orthoPath).metadata();
  const { width, height, channels } = metadata;
  const hasAlpha = channels === 4;
  broadcast('log', { message: `[Polígonos] Ortomosaico: ${width}x${height} px, ${channels} canales` });

  const cols = Math.ceil(width / tileSize);
  const rows = Math.ceil(height / tileSize);
  const totalTiles = cols * rows;

  const formatLabel = tileFormat === 'jpeg' ? 'JPEG (calidad máxima)' : 'PNG (sin pérdida)';
  broadcast('log', { message: `[Polígonos] Grilla: ${cols}x${rows} = ${totalTiles} tiles de ${tileSize}x${tileSize} px, formato ${formatLabel}` });
  broadcast('log', { message: `[Polígonos] Descartando tiles con menos de ${MIN_CONTENT_RATIO * 100}% de contenido real...` });

  let tileIndex = 0;
  let skipped = 0;
  const results = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      tileIndex++;
      const x = col * tileSize;
      const y = row * tileSize;
      const w = Math.min(tileSize, width - x);
      const h = Math.min(tileSize, height - y);

      try {
        const tileBuffer = await sharp(orthoPath)
          .extract({ left: x, top: y, width: w, height: h })
          .raw()
          .toBuffer();

        // Check how much real content this tile has (non-black, non-transparent pixels)
        const pixelCount = w * h;
        let contentPixels = 0;
        const stride = hasAlpha ? 4 : 3;

        for (let i = 0; i < tileBuffer.length; i += stride) {
          const r = tileBuffer[i];
          const g = tileBuffer[i + 1];
          const b = tileBuffer[i + 2];
          const a = hasAlpha ? tileBuffer[i + 3] : 255;
          if (a > 10 && (r > 5 || g > 5 || b > 5)) {
            contentPixels++;
          }
        }

        const contentRatio = contentPixels / pixelCount;
        if (contentRatio < MIN_CONTENT_RATIO) {
          skipped++;
          continue;
        }

        const tileExt = tileFormat === 'jpeg' ? 'jpg' : 'png';
        const tileName = `tile_r${String(row + 1).padStart(3, '0')}_c${String(col + 1).padStart(3, '0')}.${tileExt}`;
        const tilePath = path.join(polyDir, tileName);

        const tileSharp = sharp(tileBuffer, { raw: { width: w, height: h, channels } })
          .flatten({ background: { r: 255, g: 255, b: 255 } });
        await writePolygonTile(tileSharp, tilePath, tileFormat);

        const stat = fs.statSync(tilePath);
        const sizeMB = (stat.size / (1024 * 1024)).toFixed(2);
        const contentPct = (contentRatio * 100).toFixed(0);
        results.push({
          name: tileName,
          size: stat.size,
          sizeMB,
          width: w,
          height: h,
          format: tileFormat,
          contentPct,
        });
        broadcast('polygon_created', { name: tileName, sizeMB, index: tileIndex, total: totalTiles });
      } catch (err) {
        broadcast('log', { message: `[Polígonos] Error tile ${row+1},${col+1}: ${err.message}` });
      }

      if (tileIndex % 10 === 0 || tileIndex === totalTiles) {
        const pct = Math.round((tileIndex / totalTiles) * 100);
        broadcast('progress', { percent: 100, stage: `Dividiendo ortomosaico... ${pct}% (${results.length} tiles, ${skipped} vacíos)` });
      }
    }
  }

  broadcast('log', { message: `[Polígonos] Completado: ${results.length} tiles guardados, ${skipped} vacíos descartados` });
  broadcast('polygons_complete', { count: results.length, tiles: results });

  // Save a manifest for Roboflow reference
  const manifest = {
    project: projectName,
    sourceFile: `odm_orthophoto/${path.basename(orthoPath)}`,
    sourceWidth: width,
    sourceHeight: height,
    tileSize,
    tileFormat,
    gridCols: cols,
    gridRows: rows,
    totalPossible: totalTiles,
    tilesGenerated: results.length,
    tilesSkipped: skipped,
    maxFileSizeMB: 20,
    tiles: results
  };
  fs.writeFileSync(path.join(polyDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

  return results;
}

// --- Polygon API endpoints ---
app.get('/api/projects/:project/poligonos', (req, res) => {
  const polyDir = path.join(DATASETS_PATH, req.params.project, 'poligonos');
  if (!fs.existsSync(polyDir)) return res.json([]);

  const files = fs.readdirSync(polyDir)
    .filter(f => isPolygonTileFile(f))
    .map(f => {
      const stat = fs.statSync(path.join(polyDir, f));
      return {
        name: f,
        size: stat.size,
        sizeMB: (stat.size / (1024 * 1024)).toFixed(2)
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  res.json(files);
});

app.get('/api/projects/:project/poligonos/:filename', (req, res) => {
  const filePath = path.join(DATASETS_PATH, req.params.project, 'poligonos', req.params.filename);
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.sendFile(filePath);
});

app.get('/api/projects/:project/poligonos/:filename/download', (req, res) => {
  const filePath = path.join(DATASETS_PATH, req.params.project, 'poligonos', req.params.filename);
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.download(filePath);
});

app.post('/api/projects/:project/split', async (req, res) => {
  const projectName = req.params.project;
  const tileSize = parseInt(req.body?.tileSize, 10) || DEFAULT_TILE_SIZE;
  const tileFormat = req.body?.tileFormat === 'jpeg' ? 'jpeg' : 'png';
  try {
    const results = await splitOrthomosaic(projectName, tileSize, tileFormat);
    res.json({ success: true, count: results.length, tileSize, tileFormat, tiles: results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Preprocess polygons with Python/OpenCV ---
app.post('/api/projects/:project/preprocess', (req, res) => {
  if (preprocessProcess) {
    return res.status(409).json({ error: 'Ya hay un preprocesamiento en ejecución' });
  }

  const projectName = req.params.project;
  const polyDir = path.join(DATASETS_PATH, projectName, 'poligonos');
  if (!fs.existsSync(polyDir)) {
    return res.status(404).json({ error: 'No hay polígonos para preprocesar' });
  }

  const preprocDir = path.join(DATASETS_PATH, projectName, 'preprocesadas');
  if (fs.existsSync(preprocDir)) fs.rmSync(preprocDir, { recursive: true, force: true });
  fs.mkdirSync(preprocDir, { recursive: true });

  const config = {
    exposure: parseFloat(req.body?.exposure ?? 1.0),
    contrast: parseFloat(req.body?.contrast ?? 0),
    saturation: parseFloat(req.body?.saturation ?? 100),
    intensity: parseFloat(req.body?.intensity ?? 100),
    hue: parseFloat(req.body?.hue ?? 0),
    pipeline: req.body?.pipeline || 'none',
    steps: req.body?.steps || {},
    outputFormat: req.body?.outputFormat === 'png' ? 'png' : 'jpeg',
  };
  if (config.pipeline === 'piedras') {
    config.steps = { ...config.steps, lab_l_after_piedras: false, otsu_after_lab: false };
  }

  const configPath = path.join(preprocDir, '_config.json');
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));

  const scriptPath = path.join(__dirname, 'preprocess.py');

  broadcast('preprocess', { status: 'starting', message: 'Iniciando preprocesamiento...' });

  preprocessProcess = spawn('python', [
    scriptPath,
    '--input', polyDir,
    '--output', preprocDir,
    '--config', configPath,
  ], { shell: true });

  let buffer = '';

  preprocessProcess.stdout.on('data', (data) => {
    buffer += data.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.type === 'progress') {
          broadcast('preprocess_progress', {
            current: msg.current,
            total: msg.total,
            filename: msg.filename,
            sizeMB: msg.sizeMB,
          });
          broadcast('preprocess_tile_created', {
            name: msg.filename,
            sizeMB: msg.sizeMB,
            index: msg.current,
            total: msg.total,
          });
        } else if (msg.type === 'complete') {
          broadcast('preprocess_complete', { count: msg.count, errors: msg.errors });
        } else if (msg.type === 'error_file') {
          broadcast('log', { message: `[Preproc] Error ${msg.filename}: ${msg.error}` });
        }
      } catch { /* non-JSON line */ }
    }
  });

  preprocessProcess.stderr.on('data', (data) => {
    broadcast('log', { message: `[Preproc] ${data.toString()}` });
  });

  preprocessProcess.on('close', (code) => {
    preprocessProcess = null;
    if (code === 0) {
      broadcast('preprocess', { status: 'completed', message: 'Preprocesamiento completado.' });
    } else {
      broadcast('preprocess', { status: 'error', message: `Preprocesamiento terminó con código: ${code}` });
    }
  });

  preprocessProcess.on('error', (err) => {
    preprocessProcess = null;
    broadcast('preprocess', { status: 'error', message: `Error al iniciar Python: ${err.message}` });
  });

  res.json({ status: 'started' });
});

app.post('/api/projects/:project/preprocess/cancel', (_req, res) => {
  if (preprocessProcess) {
    preprocessProcess.kill('SIGTERM');
    preprocessProcess = null;
    broadcast('preprocess', { status: 'cancelled', message: 'Preprocesamiento cancelado.' });
    res.json({ status: 'cancelled' });
  } else {
    res.status(404).json({ error: 'No hay preprocesamiento en ejecución' });
  }
});

app.get('/api/projects/:project/preprocessed', (req, res) => {
  const preprocDir = path.join(DATASETS_PATH, req.params.project, 'preprocesadas');
  if (!fs.existsSync(preprocDir)) return res.json([]);

  const files = fs.readdirSync(preprocDir)
    .filter(f => /\.(jpg|jpeg|png)$/i.test(f))
    .map(f => {
      const stat = fs.statSync(path.join(preprocDir, f));
      return {
        name: f,
        size: stat.size,
        sizeMB: (stat.size / (1024 * 1024)).toFixed(2)
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  res.json(files);
});

app.get('/api/projects/:project/preprocessed/:filename', (req, res) => {
  const filePath = path.join(DATASETS_PATH, req.params.project, 'preprocesadas', req.params.filename);
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.set('Cache-Control', 'no-store');
  res.sendFile(filePath);
});

app.get('/api/projects/:project/preprocessed/:filename/download', (req, res) => {
  const filePath = path.join(DATASETS_PATH, req.params.project, 'preprocesadas', req.params.filename);
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.download(filePath);
});

function modelDetectionRunKey(model, task, version) {
  return [model, task, version]
    .map((value) => String(value).replace(/[^a-zA-Z0-9_-]+/g, '_'))
    .join('__');
}

function migrateLegacyModelDetection(projectName) {
  const detectionsRoot = path.join(DATASETS_PATH, projectName, 'detecciones_modelo');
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
  const migrated = { ...data, run_key: runKey };
  fs.writeFileSync(runResult, JSON.stringify(migrated, null, 2));

  for (const name of ['tiles', 'overlay.png']) {
    const source = path.join(detectionsRoot, name);
    const destination = path.join(runDirectory, name);
    if (fs.existsSync(source) && !fs.existsSync(destination)) {
      fs.renameSync(source, destination);
    }
  }
  fs.rmSync(legacyResult, { force: true });
}

// --- Detection with a selectable trained model ---
app.post('/api/projects/:project/detection/model', async (req, res) => {
  if (preprocessProcess || stonesDetectionProcess || despoblacionDetectionProcess || modelDetectionProcess) {
    return res.status(409).json({ error: 'Ya hay un proceso de detección en ejecución' });
  }

  const projectName = req.params.project;
  const conf = Math.min(0.99, Math.max(0.01, Number(req.body?.conf ?? 0.25)));
  let selectedModel;
  try {
    selectedModel = modelCatalog.resolve({
      model: req.body?.model,
      task: req.body?.task || 'detection',
      version: req.body?.version
    });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  const {
    model: modelId,
    task,
    version,
    path: modelPath,
    label: modelLabel,
    color: modelColor
  } = selectedModel;
  if (!hasDetectionPython()) {
    return res.status(500).json({ error: `Python de detección no encontrado: ${DETECTION_PYTHON}` });
  }

  const orthoPath = resolveOrthophotoPath(projectName);
  if (!fs.existsSync(orthoPath)) {
    return res.status(404).json({ error: 'Primero debes subir un ortomosaico al proyecto' });
  }

  const polyDir = path.join(DATASETS_PATH, projectName, 'poligonos');
  let manifestPath = path.join(polyDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    try {
      await splitOrthomosaic(projectName, DEFAULT_TILE_SIZE);
      manifestPath = path.join(polyDir, 'manifest.json');
    } catch (error) {
      return res.status(500).json({ error: `No se pudo preparar el ortomosaico: ${error.message}` });
    }
  }

  const detectionsRoot = path.join(DATASETS_PATH, projectName, 'detecciones_modelo');
  try {
    migrateLegacyModelDetection(projectName);
  } catch (error) {
    return res.status(500).json({
      error: `No se pudo conservar la detección anterior: ${error.message}`
    });
  }

  const runKey = modelDetectionRunKey(modelId, task, version);
  const detectionsDir = path.join(detectionsRoot, 'runs', runKey);
  if (fs.existsSync(detectionsDir)) fs.rmSync(detectionsDir, { recursive: true, force: true });
  fs.mkdirSync(detectionsDir, { recursive: true });

  let previewPath;
  try {
    previewPath = await ensureOrthophotoPreview(projectName);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
  const overlayPath = path.join(detectionsDir, 'overlay.png');

  broadcast('model_detection', {
    status: 'starting',
    message: `Iniciando ${modelLabel} · ${version}...`,
    project: projectName
  });
  res.json({ status: 'started' });

  modelDetectionProcess = spawn(DETECTION_PYTHON, [
    path.join(__dirname, 'detect_stones.py'),
    '--input', polyDir,
    '--originals', polyDir,
    '--output', detectionsDir,
    '--model', modelPath,
    '--manifest', manifestPath,
    '--preview', previewPath,
    '--overlay-out', overlayPath,
    '--task', task,
    '--color', modelColor,
    '--label', modelLabel,
    '--conf', String(conf)
  ], { shell: true });

  let outputBuffer = '';
  modelDetectionProcess.stdout.on('data', (data) => {
    outputBuffer += data.toString();
    const lines = outputBuffer.split('\n');
    outputBuffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const message = JSON.parse(line);
        if (message.type === 'progress') {
          broadcast('model_detection_progress', {
            project: projectName,
            current: message.current,
            total: message.total,
            filename: message.filename,
            detections: message.detections ?? 0
          });
        }
      } catch { /* ignore non-JSON output */ }
    }
  });
  modelDetectionProcess.stderr.on('data', (data) => {
    broadcast('log', { message: `[Detección/${modelId}] ${data.toString()}` });
  });
  modelDetectionProcess.on('error', (error) => {
    modelDetectionProcess = null;
    broadcast('model_detection', { status: 'error', project: projectName, message: error.message });
  });
  modelDetectionProcess.on('close', (code) => {
    modelDetectionProcess = null;
    if (code !== 0) {
      broadcast('model_detection', {
        status: 'error',
        project: projectName,
        message: `La detección terminó con código ${code}`
      });
      return;
    }

    const resultPath = path.join(detectionsDir, 'detections.json');
    try {
      const result = JSON.parse(fs.readFileSync(resultPath, 'utf-8'));
      fs.writeFileSync(resultPath, JSON.stringify({
        ...result,
        selected_model: modelId,
        selected_model_label: modelLabel,
        selected_model_color: modelColor,
        selected_task: task,
        selected_version: version,
        run_key: runKey,
        confidence_threshold: conf
      }, null, 2));
    } catch { /* the detector already reports malformed/missing output */ }

    broadcast('model_detection', {
      status: 'completed',
      project: projectName,
      message: 'Detección completada.'
    });
  });
});

const combinedModelDetectionCache = new Map();

function readCombinedModelDetections(projectName) {
  const detectionsRoot = path.join(DATASETS_PATH, projectName, 'detecciones_modelo');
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
    combinedModelDetectionCache.delete(projectName);
    return { total_tiles: 0, total_detections: 0, detections: [], runs: [] };
  }

  const fingerprint = resultPaths
    .map((resultPath) => `${resultPath}:${fs.statSync(resultPath).mtimeMs}`)
    .sort()
    .join('|');
  const cached = combinedModelDetectionCache.get(projectName);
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
  combinedModelDetectionCache.set(projectName, { fingerprint, data: combined });
  return combined;
}

app.get('/api/projects/:project/detection/model', (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    return res.json(readCombinedModelDetections(req.params.project));
  } catch {
    return res.status(500).json({ error: 'No se pudo leer el resultado de detección' });
  }
});

app.get('/api/projects/:project/detection/model/download-tif', async (req, res) => {
  const projectName = req.params.project;
  const detectionsRoot = path.join(DATASETS_PATH, projectName, 'detecciones_modelo');
  const combinedPath = path.join(detectionsRoot, 'combined_detections.json');
  const annotatedTif = path.join(detectionsRoot, 'ortomosaico_detecciones.tif');
  const overlayGenerator = path.join(__dirname, 'make_overlay_tif.py');
  const orthoPath = resolveOrthophotoPath(projectName);

  if (!orthoPath || !fs.existsSync(orthoPath)) {
    return res.status(404).json({ error: 'Ortomosaico TIF no encontrado' });
  }

  try {
    const combined = readCombinedModelDetections(projectName);
    if (!combined.detections.length) {
      return res.status(404).json({ error: 'No hay detecciones para exportar' });
    }
    const newestInput = Math.max(
      fs.statSync(orthoPath).mtimeMs,
      fs.statSync(overlayGenerator).mtimeMs,
      ...combined.runs.map((run) => Number(run.modified_at || 0))
    );
    const needsRegeneration = !fs.existsSync(annotatedTif)
      || fs.statSync(annotatedTif).mtimeMs < newestInput;

    if (needsRegeneration) {
      fs.mkdirSync(detectionsRoot, { recursive: true });
      fs.writeFileSync(combinedPath, JSON.stringify(combined));
      await new Promise((resolve, reject) => {
        const proc = spawn(DETECTION_PYTHON, [
          overlayGenerator,
          '--tif', orthoPath,
          '--detections', combinedPath,
          '--output', annotatedTif
        ], { shell: true });
        proc.stderr.on('data', (data) => console.error('[model-overlay-tif]', data.toString()));
        proc.on('close', (code) => (
          code === 0 ? resolve() : reject(new Error(`make_overlay_tif exit ${code}`))
        ));
      });
    }

    res.set('Content-Type', 'image/tiff');
    res.set(
      'Content-Disposition',
      `attachment; filename="${projectName}_ortomosaico_detecciones.tif"`
    );
    res.set('Cache-Control', 'no-store');
    return res.sendFile(annotatedTif);
  } catch (error) {
    return res.status(500).json({ error: `No se pudo generar el GeoTIFF: ${error.message}` });
  }
});

app.get('/api/projects/:project/detection/model/tiles/combined/:filename', async (req, res) => {
  const filename = path.basename(req.params.filename);
  const originalTile = path.join(
    DATASETS_PATH,
    req.params.project,
    'poligonos',
    filename
  );
  if (!fs.existsSync(originalTile)) return res.status(404).send('Not found');

  try {
    const combined = readCombinedModelDetections(req.params.project);
    const detections = combined.detections.filter((item) => item.tile === filename);
    if (!detections.length) return res.status(404).send('Not found');

    const metadata = await sharp(originalTile).metadata();
    const width = metadata.width;
    const height = metadata.height;
    const escapeXml = (value) => String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&apos;');
    const validColor = (value) => (
      /^#[0-9a-fA-F]{6}$/.test(value || '') ? value : '#e6194b'
    );

    const shapes = [];
    const labels = [];
    for (const detection of detections) {
      const color = validColor(detection.color);
      const polygon = detection.polygon_tile || [];
      const box = detection.bbox_tile;

      if (polygon.length >= 3) {
        const points = polygon
          .map((point) => `${Number(point[0]).toFixed(1)},${Number(point[1]).toFixed(1)}`)
          .join(' ');
        shapes.push(
          `<polygon points="${points}" fill="${color}" fill-opacity="0.32" ` +
          `stroke="${color}" stroke-width="1"/>`
        );
      } else if (box) {
        shapes.push(
          `<rect x="${box.x1}" y="${box.y1}" width="${Math.max(1, box.x2 - box.x1)}" ` +
          `height="${Math.max(1, box.y2 - box.y1)}" fill="none" ` +
          `stroke="${color}" stroke-width="1"/>`
        );
      }

      if (box) {
        const text = `${detection.model_label || detection.class_name || 'Modelo'} ` +
          `${Number(detection.confidence || 0).toFixed(2)}`;
        const labelWidth = Math.max(54, text.length * 6.6 + 10);
        const labelX = Math.max(1, Math.min(Number(box.x1), width - labelWidth - 1));
        const labelY = Math.max(1, Number(box.y1) - 18);
        labels.push(
          `<rect x="${labelX}" y="${labelY}" width="${labelWidth}" height="17" ` +
          `rx="3" fill="${color}" fill-opacity="0.94"/>` +
          `<text x="${labelX + 5}" y="${labelY + 12}" fill="#fff" ` +
          `font-family="Arial, sans-serif" font-size="11" font-weight="700">` +
          `${escapeXml(text)}</text>`
        );
      }
    }

    const svg = Buffer.from(
      `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">` +
      `${shapes.join('')}${labels.join('')}</svg>`
    );
    const output = await sharp(originalTile)
      .composite([{ input: svg }])
      .png()
      .toBuffer();
    res.type('png');
    res.set('Cache-Control', 'no-store');
    return res.send(output);
  } catch (error) {
    return res.status(500).json({ error: `No se pudo componer la tesela: ${error.message}` });
  }
});

app.get('/api/projects/:project/detection/model/tiles/:runKey/:filename', (req, res) => {
  const runDirectory = req.params.runKey === '__legacy__'
    ? path.join(DATASETS_PATH, req.params.project, 'detecciones_modelo')
    : path.join(
      DATASETS_PATH,
      req.params.project,
      'detecciones_modelo',
      'runs',
      path.basename(req.params.runKey)
    );
  const filePath = path.join(runDirectory, 'tiles', path.basename(req.params.filename));
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.set('Cache-Control', 'no-store');
  res.sendFile(filePath);
});

app.get('/api/projects/:project/detection/model/tiles/:filename', (req, res) => {
  const filePath = path.join(
    DATASETS_PATH,
    req.params.project,
    'detecciones_modelo',
    'tiles',
    path.basename(req.params.filename)
  );
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.set('Cache-Control', 'no-store');
  res.sendFile(filePath);
});

// --- Stone detection over preprocessed polygons ---
app.post('/api/projects/:project/detection/stones', async (req, res) => {
  if (preprocessProcess || stonesDetectionProcess) {
    return res.status(409).json({ error: 'Ya hay un proceso de preprocesamiento/detección en ejecución' });
  }

  const projectName = req.params.project;
  const polyDir = path.join(DATASETS_PATH, projectName, 'poligonos');
  const manifestPath = path.join(polyDir, 'manifest.json');
  if (!fs.existsSync(polyDir) || !fs.existsSync(manifestPath)) {
    return res.status(404).json({ error: 'No hay polígonos/manifest para detección' });
  }
  if (!fs.existsSync(STONES_MODEL_PATH)) {
    return res.status(404).json({ error: `Modelo no encontrado: ${STONES_MODEL_PATH}` });
  }
  if (!hasDetectionPython()) {
    return res.status(500).json({ error: `Python de detección no encontrado: ${DETECTION_PYTHON}` });
  }

  const preprocDir = path.join(DATASETS_PATH, projectName, 'preprocesadas');
  if (fs.existsSync(preprocDir)) fs.rmSync(preprocDir, { recursive: true, force: true });
  fs.mkdirSync(preprocDir, { recursive: true });
  const configPath = path.join(preprocDir, '_config.json');
  fs.writeFileSync(configPath, JSON.stringify(STONES_PREPROCESS_CONFIG, null, 2));

  const detectionsDir = path.join(DATASETS_PATH, projectName, 'detecciones_piedras');
  if (fs.existsSync(detectionsDir)) fs.rmSync(detectionsDir, { recursive: true, force: true });
  fs.mkdirSync(detectionsDir, { recursive: true });

  const previewPath = await ensureOrthophotoPreview(projectName);
  const overlayPath = path.join(detectionsDir, 'overlay.png');

  broadcast('stones_detection', { status: 'starting', message: 'Iniciando preprocesado para piedras...' });
  res.json({ status: 'started' });

  preprocessProcess = spawn('python', [
    path.join(__dirname, 'preprocess.py'),
    '--input', polyDir,
    '--output', preprocDir,
    '--config', configPath,
  ], { shell: true });

  let preprocBuffer = '';
  preprocessProcess.stdout.on('data', (data) => {
    preprocBuffer += data.toString();
    const lines = preprocBuffer.split('\n');
    preprocBuffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.type === 'progress') {
          broadcast('stones_detection_progress', {
            phase: 'preprocess',
            current: msg.current,
            total: msg.total,
            filename: msg.filename,
          });
        }
      } catch { /* ignore */ }
    }
  });
  preprocessProcess.stderr.on('data', (data) => {
    broadcast('log', { message: `[Stones/Preproc] ${data.toString()}` });
  });

  preprocessProcess.on('close', (code) => {
    preprocessProcess = null;
    if (code !== 0) {
      broadcast('stones_detection', { status: 'error', message: `Error preprocesando piedras (code ${code})` });
      return;
    }

    broadcast('stones_detection', { status: 'processing', message: 'Preprocesado listo. Iniciando detección...' });
    stonesDetectionProcess = spawn(DETECTION_PYTHON, [
      path.join(__dirname, 'detect_stones.py'),
      '--input', preprocDir,
      '--originals', polyDir,
      '--output', detectionsDir,
      '--model', STONES_MODEL_PATH,
      '--manifest', manifestPath,
      '--preview', previewPath,
      '--overlay-out', overlayPath,
      '--conf', String(parseFloat(req.body?.conf ?? 0.25)),
    ], { shell: true });

    let detBuffer = '';
    stonesDetectionProcess.stdout.on('data', (data) => {
      detBuffer += data.toString();
      const lines = detBuffer.split('\n');
      detBuffer = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.type === 'progress') {
            broadcast('stones_detection_progress', {
              phase: 'detection',
              current: msg.current,
              total: msg.total,
              filename: msg.filename,
              detections: msg.detections ?? 0,
            });
          }
          if (msg.type === 'complete') {
            broadcast('stones_detection_complete', {
              totalTiles: msg.count ?? 0,
              totalDetections: msg.detections ?? 0,
            });
          }
        } catch { /* ignore */ }
      }
    });
    stonesDetectionProcess.stderr.on('data', (data) => {
      broadcast('log', { message: `[Stones/Detect] ${data.toString()}` });
    });
    stonesDetectionProcess.on('close', (detCode) => {
      stonesDetectionProcess = null;
      if (detCode === 0) {
        broadcast('stones_detection', { status: 'completed', message: 'Detección de piedras completada.' });
      } else {
        broadcast('stones_detection', { status: 'error', message: `Error en detección de piedras (code ${detCode})` });
      }
    });
  });
});

app.get('/api/projects/:project/detection/stones', (req, res) => {
  const filePath = path.join(DATASETS_PATH, req.params.project, 'detecciones_piedras', 'detections.json');
  if (!fs.existsSync(filePath)) return res.json({ total_tiles: 0, total_detections: 0, detections: [] });
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    return res.json(data);
  } catch {
    return res.status(500).json({ error: 'No se pudo leer resultados de detección' });
  }
});

app.get('/api/projects/:project/detection/stones/overlay', (req, res) => {
  const filePath = path.join(DATASETS_PATH, req.params.project, 'detecciones_piedras', 'overlay.png');
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.set('Cache-Control', 'no-store');
  res.sendFile(filePath);
});

app.get('/api/projects/:project/detection/stones/download-tif', async (req, res) => {
  const projectName  = req.params.project;
  const detectPath   = path.join(DATASETS_PATH, projectName, 'detecciones_piedras', 'detections.json');
  const annotatedTif = path.join(DATASETS_PATH, projectName, 'detecciones_piedras', 'annotated_ortho.tif');

  if (!fs.existsSync(detectPath)) {
    return res.status(404).json({ error: 'No hay detecciones para este proyecto' });
  }

  const orthoPath = resolveOrthophotoPath(projectName);
  if (!orthoPath || !fs.existsSync(orthoPath)) {
    return res.status(404).json({ error: 'Ortomosaico TIF no encontrado' });
  }

  // Regenerate annotated TIF only if detections.json is newer
  const detectMtime = fs.statSync(detectPath).mtimeMs;
  const needsRegen  = !fs.existsSync(annotatedTif) ||
                      fs.statSync(annotatedTif).mtimeMs < detectMtime;

  if (needsRegen) {
    await new Promise((resolve, reject) => {
      const proc = spawn(DETECTION_PYTHON, [
        path.join(__dirname, 'make_overlay_tif.py'),
        '--tif',        orthoPath,
        '--detections', detectPath,
        '--output',     annotatedTif,
      ], { shell: true });
      proc.stderr.on('data', (d) => console.error('[make_overlay_tif]', d.toString()));
      proc.on('close', (code) => code === 0 ? resolve() : reject(new Error(`make_overlay_tif exit ${code}`)));
    });
  }

  const fname = `${projectName}_piedras_detecciones.tif`;
  res.set('Content-Type', 'image/tiff');
  res.set('Content-Disposition', `attachment; filename="${fname}"`);
  res.set('Cache-Control', 'no-store');
  res.sendFile(annotatedTif);
});

app.get('/api/projects/:project/detection/stones/tiles/:filename', (req, res) => {
  const filePath = path.join(DATASETS_PATH, req.params.project, 'detecciones_piedras', 'tiles', req.params.filename);
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.set('Cache-Control', 'no-store');
  res.sendFile(filePath);
});

// --- Despoblacion detection (computer vision over vegetation mask) ---
app.post('/api/projects/:project/detection/despoblacion', async (req, res) => {
  if (preprocessProcess || stonesDetectionProcess || despoblacionDetectionProcess) {
    return res.status(409).json({ error: 'Ya hay un proceso de preprocesamiento/detección en ejecución' });
  }

  const projectName = req.params.project;
  const polyDir = path.join(DATASETS_PATH, projectName, 'poligonos');
  const manifestPath = path.join(polyDir, 'manifest.json');
  if (!fs.existsSync(polyDir) || !fs.existsSync(manifestPath)) {
    return res.status(404).json({ error: 'No hay polígonos/manifest para detección' });
  }

  const orthoPath = resolveOrthophotoPath(projectName);
  if (!fs.existsSync(orthoPath)) {
    return res.status(404).json({ error: 'Ortomosaico georreferenciado no encontrado' });
  }

  const autoCell = req.body?.autoCell !== false;
  const cellSizeM = parseFloat(req.body?.cellSizeM ?? 1.0);
  const vegThreshold = parseFloat(req.body?.vegThreshold ?? 20.0);
  const invertMask = Boolean(req.body?.invertMask);

  const preprocDir = path.join(DATASETS_PATH, projectName, 'preprocesadas_despoblacion');
  if (fs.existsSync(preprocDir)) fs.rmSync(preprocDir, { recursive: true, force: true });
  fs.mkdirSync(preprocDir, { recursive: true });
  const configPath = path.join(preprocDir, '_config.json');
  fs.writeFileSync(configPath, JSON.stringify(DESPOBLACION_PREPROCESS_CONFIG, null, 2));

  const detectionsDir = path.join(DATASETS_PATH, projectName, 'deteccion_despoblacion');
  if (fs.existsSync(detectionsDir)) fs.rmSync(detectionsDir, { recursive: true, force: true });
  fs.mkdirSync(detectionsDir, { recursive: true });

  const previewPath = await ensureOrthophotoPreview(projectName);
  const overlayPath = path.join(detectionsDir, 'overlay.png');
  const outlinePath = path.join(detectionsDir, 'outline.png');

  broadcast('despoblacion', { status: 'starting', message: 'Iniciando preprocesado para despoblación...' });
  res.json({ status: 'started' });

  preprocessProcess = spawn('python', [
    path.join(__dirname, 'preprocess.py'),
    '--input', polyDir,
    '--output', preprocDir,
    '--config', configPath,
  ], { shell: true });

  let preprocBuffer = '';
  preprocessProcess.stdout.on('data', (data) => {
    preprocBuffer += data.toString();
    const lines = preprocBuffer.split('\n');
    preprocBuffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.type === 'progress') {
          broadcast('despoblacion_progress', {
            phase: 'preprocess',
            current: msg.current,
            total: msg.total,
            filename: msg.filename,
          });
        }
      } catch { /* ignore */ }
    }
  });
  preprocessProcess.stderr.on('data', (data) => {
    broadcast('log', { message: `[Despoblacion/Preproc] ${data.toString()}` });
  });

  preprocessProcess.on('close', (code) => {
    preprocessProcess = null;
    if (code !== 0) {
      broadcast('despoblacion', { status: 'error', message: `Error preprocesando despoblación (code ${code})` });
      return;
    }

    broadcast('despoblacion', { status: 'processing', message: 'Preprocesado listo. Analizando cobertura...' });
    despoblacionDetectionProcess = spawn('python', [
      path.join(__dirname, 'detect_despoblacion.py'),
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
      ...(invertMask ? ['--invert-mask'] : []),
    ], { shell: true });

    let detBuffer = '';
    despoblacionDetectionProcess.stdout.on('data', (data) => {
      detBuffer += data.toString();
      const lines = detBuffer.split('\n');
      detBuffer = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.type === 'log') {
            broadcast('log', { message: msg.message });
          }
          if (msg.type === 'progress') {
            broadcast('despoblacion_progress', {
              phase: 'detection',
              current: msg.current,
              total: msg.total,
              filename: msg.filename,
            });
          }
          if (msg.type === 'complete') {
            broadcast('despoblacion_complete', {
              totalTiles: msg.count ?? 0,
              regions: msg.regions ?? 0,
              levels: msg.levels ?? { '1': 0, '2': 0, '3': 0 },
              areaTotalM2: msg.area_total_m2 ?? 0,
            });
          }
          if (msg.type === 'error') {
            broadcast('log', { message: `[Despoblacion] ERROR: ${msg.message}` });
          }
        } catch { /* ignore */ }
      }
    });
    despoblacionDetectionProcess.stderr.on('data', (data) => {
      broadcast('log', { message: `[Despoblacion/Detect] ${data.toString()}` });
    });
    despoblacionDetectionProcess.on('close', (detCode) => {
      despoblacionDetectionProcess = null;
      if (detCode === 0) {
        broadcast('despoblacion', { status: 'completed', message: 'Detección de despoblación completada.' });
      } else {
        broadcast('despoblacion', { status: 'error', message: `Error en detección de despoblación (code ${detCode})` });
      }
    });
  });
});

app.get('/api/projects/:project/detection/despoblacion', (req, res) => {
  const filePath = path.join(DATASETS_PATH, req.params.project, 'deteccion_despoblacion', 'despoblacion.json');
  if (!fs.existsSync(filePath)) {
    return res.json({ regions: 0, levels: { '1': 0, '2': 0, '3': 0 }, cells: [] });
  }
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    return res.json(data);
  } catch {
    return res.status(500).json({ error: 'No se pudo leer resultados de despoblación' });
  }
});

app.get('/api/projects/:project/detection/despoblacion/overlay', (req, res) => {
  const filePath = path.join(DATASETS_PATH, req.params.project, 'deteccion_despoblacion', 'overlay.png');
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.set('Cache-Control', 'no-store');
  res.sendFile(filePath);
});

app.get('/api/projects/:project/detection/despoblacion/outline', (req, res) => {
  const filePath = path.join(DATASETS_PATH, req.params.project, 'deteccion_despoblacion', 'outline.png');
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.set('Cache-Control', 'no-store');
  res.sendFile(filePath);
});

// --- WebSocket ---
wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'connected', isProcessing, project: currentProject }));
});

userRepository.initialize()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`AgroVision Server running on http://localhost:${PORT}`);
      console.log(`PostgreSQL conectado en ${DB_HOST}:${DB_PORT}/${DB_NAME}`);
      console.log('Usuario inicial disponible: admin/admin');
      cleanupPendingDeletionsOnStartup().catch(() => {});
    });
  })
  .catch((err) => {
    console.error('No se pudo inicializar PostgreSQL:', err.message);
    process.exit(1);
  });
