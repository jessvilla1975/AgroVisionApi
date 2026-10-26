export const CATEGORIES = [
  { id: 'stress', label: 'Estrés', taskKey: { detect: 'detection', segment: 'segmentation' } },
  { id: 'stones', label: 'Piedras', taskKey: { detect: 'detection', segment: 'segmentation' } },
  { id: 'weeds', label: 'Malezas', taskKey: { detect: 'detection', segment: 'segmentation' } },
  { id: 'custom', label: 'Personalizado', taskKey: { detect: 'detection', segment: 'segmentation' } }
];

export const TASKS = [
  { id: 'detect', label: 'Bounding box (detección)', yolo: 'detect' },
  { id: 'segment', label: 'Segmentación (máscaras)', yolo: 'segment' }
];

export const MODEL_SIZES = [
  { id: 'n', label: 'Nano', hint: 'Rápido, menos preciso' },
  { id: 's', label: 'Small', hint: 'Buen equilibrio ligero' },
  { id: 'm', label: 'Medium', hint: 'El que mejor ha funcionado aquí' },
  { id: 'l', label: 'Large', hint: 'Más preciso, más VRAM' },
  { id: 'x', label: 'XLarge', hint: 'Máxima capacidad, mucha VRAM' }
];

export const OPTIMIZERS = ['auto', 'SGD', 'Adam', 'AdamW', 'NAdam', 'RAdam', 'RMSProp'];

export const PRESETS = {
  rapido: {
    label: 'Rápido',
    hint: 'Prueba en minutos',
    values: { size: 'n', epochs: 40, batch: 16, imgsz: 512, patience: 0, optimizer: 'AdamW' }
  },
  equilibrado: {
    label: 'Equilibrado',
    hint: 'Receta habitual',
    values: { size: 'm', epochs: 120, batch: 8, imgsz: 640, patience: 0, optimizer: 'AdamW' }
  },
  calidad: {
    label: 'Calidad',
    hint: 'Más épocas y modelo grande',
    values: { size: 'l', epochs: 200, batch: 4, imgsz: 640, patience: 0, optimizer: 'AdamW' }
  }
};

export const DEFAULT_TRAINING = {
  category: 'custom',
  task: 'detect',
  size: 'm',
  epochs: 120,
  batch: 8,
  imgsz: 640,
  optimizer: 'AdamW',
  device: '0',
  patience: 0,
  lr0: 0.001,
  lrf: 0.01,
  momentum: 0.937,
  weightDecay: 0.0005,
  warmupEpochs: 3,
  mosaic: 1,
  closeMosaic: 10,
  hsvH: 0.015,
  hsvS: 0.7,
  hsvV: 0.4,
  flipud: 0,
  fliplr: 0.5,
  degrees: 0,
  scale: 0.5,
  translate: 0.1,
  erasing: 0.4,
  cosLr: true,
  seed: 42,
  workers: 0,
  runName: ''
};

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function num(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function int(value, fallback, min, max) {
  return Math.round(num(value, fallback, min, max));
}

function flag(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return Boolean(value);
}

export function parseRoboflowYaml(text) {
  const out = { path: '', train: '', val: '', test: '', nc: 0, names: [] };
  for (const line of String(text || '').split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z_][\w]*):\s*(.*)$/);
    if (!match) continue;
    const [, key, raw] = match;
    const value = raw.replace(/^['"]|['"]$/g, '').trim();
    if (key === 'path' || key === 'train' || key === 'val' || key === 'test') out[key] = value;
    if (key === 'nc' && value) out.nc = Number(value) || 0;
    if (key === 'names' && value.startsWith('[')) {
      out.names = value
        .slice(1, value.lastIndexOf(']'))
        .split(',')
        .map((item) => item.trim().replace(/^['"]+|['"]+$/g, '').trim())
        .filter(Boolean);
    }
  }
  if (!out.names.length) {
    let inNames = false;
    for (const line of String(text || '').split(/\r?\n/)) {
      if (/^names:\s*$/.test(line)) {
        inNames = true;
        continue;
      }
      if (!inNames) continue;
      const item = line.match(/^\s+-\s+['"]?([^'"#]+)['"]?/) || line.match(/^\s+\d+\s*:\s*['"]?([^'"#]+)['"]?/);
      if (item) {
        out.names.push(item[1].trim());
        continue;
      }
      if (/^\S/.test(line)) break;
    }
  }
  if (!out.nc) out.nc = out.names.length;
  return out;
}

export function classifyLabelLine(line) {
  const parts = String(line || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 6) return 'segment';
  if (parts.length === 5) return 'detect';
  return null;
}

export function summarizeLabelKinds(kinds) {
  const detect = kinds.filter((kind) => kind === 'detect').length;
  const segment = kinds.filter((kind) => kind === 'segment').length;
  let suggested = 'detect';
  if (segment && !detect) suggested = 'segment';
  else if (segment > detect) suggested = 'segment';
  return { detect, segment, suggested };
}

export function sanitizeRunName(value, fallback) {
  const cleaned = String(value || '')
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return cleaned || fallback;
}

export function buildRunName({ category, task, size, stamp, alias }) {
  const stem = sanitizeRunName(alias, category);
  return sanitizeRunName(`${category}_${task}_${size}_${stem}_${stamp}`, `run_${stamp}`);
}

export function normalizeTrainingConfig(input = {}, defaults = DEFAULT_TRAINING) {
  const category = CATEGORIES.some((item) => item.id === input.category) ? input.category : defaults.category;
  const task = TASKS.some((item) => item.id === input.task) ? input.task : defaults.task;
  const size = MODEL_SIZES.some((item) => item.id === input.size) ? input.size : defaults.size;
  const optimizer = OPTIMIZERS.includes(input.optimizer) ? input.optimizer : defaults.optimizer;
  const device = String(input.device ?? defaults.device).trim() || '0';
  if (!/^(cpu|\d+)$/i.test(device)) throw fail('El dispositivo debe ser 0, 1… o cpu.');

  const config = {
    folder: String(input.folder || '').trim(),
    category,
    task,
    size,
    epochs: int(input.epochs, defaults.epochs, 1, 1000),
    batch: int(input.batch, defaults.batch, 1, 64),
    imgsz: int(input.imgsz, defaults.imgsz, 256, 1280),
    optimizer,
    device: device.toLowerCase(),
    patience: int(input.patience, defaults.patience, 0, 200),
    lr0: num(input.lr0, defaults.lr0, 1e-6, 1),
    lrf: num(input.lrf, defaults.lrf, 1e-6, 1),
    momentum: num(input.momentum, defaults.momentum, 0, 1),
    weightDecay: num(input.weightDecay, defaults.weightDecay, 0, 0.1),
    warmupEpochs: num(input.warmupEpochs, defaults.warmupEpochs, 0, 20),
    mosaic: num(input.mosaic, defaults.mosaic, 0, 1),
    closeMosaic: int(input.closeMosaic, defaults.closeMosaic, 0, 50),
    hsvH: num(input.hsvH, defaults.hsvH, 0, 1),
    hsvS: num(input.hsvS, defaults.hsvS, 0, 1),
    hsvV: num(input.hsvV, defaults.hsvV, 0, 1),
    flipud: num(input.flipud, defaults.flipud, 0, 1),
    fliplr: num(input.fliplr, defaults.fliplr, 0, 1),
    degrees: num(input.degrees, defaults.degrees, 0, 45),
    scale: num(input.scale, defaults.scale, 0, 1),
    translate: num(input.translate, defaults.translate, 0, 0.5),
    erasing: num(input.erasing, defaults.erasing, 0, 0.9),
    cosLr: flag(input.cosLr, defaults.cosLr),
    seed: int(input.seed, defaults.seed, 0, 99999),
    workers: int(input.workers, defaults.workers, 0, 8),
    runName: String(input.runName || '').trim()
  };
  if (!config.folder) throw fail('Elige la carpeta del dataset de Roboflow.');
  return config;
}

export function taskFolder(category, task) {
  const entry = CATEGORIES.find((item) => item.id === category);
  return entry?.taskKey[task] || (task === 'segment' ? 'segmentation' : 'detection');
}

export function baseModelName(task, size) {
  return task === 'segment' ? `yolov8${size}-seg.pt` : `yolov8${size}.pt`;
}

export function estimateEta(epochDurations, epoch, total) {
  const samples = epochDurations.slice(-5).filter((value) => value > 0);
  if (!samples.length || epoch >= total) return null;
  const avg = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  return Math.round(avg * (total - epoch));
}
