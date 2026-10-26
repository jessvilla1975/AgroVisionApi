import fs from 'fs';
import path from 'path';
import {
  classifyLabelLine,
  parseRoboflowYaml,
  summarizeLabelKinds
} from '../../domain/customTraining/CustomTrainingConfig.js';

const IMAGE_EXT = /\.(jpe?g|png|bmp|webp)$/i;
const YAML_NAMES = ['data.yaml', 'data.yml'];

function serviceError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export function listDrives() {
  const drives = [];
  for (let code = 65; code <= 90; code += 1) {
    const letter = String.fromCharCode(code);
    const root = `${letter}:\\`;
    try {
      if (fs.existsSync(root)) drives.push({ name: `${letter}:`, path: root });
    } catch {
      /* unidad no lista */
    }
  }
  return drives;
}

export function browseFolder(rawPath) {
  if (!rawPath) {
    return { path: '', parent: null, dirs: [], files: [], drives: listDrives(), isDataset: false };
  }
  const resolved = path.resolve(String(rawPath));
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw serviceError('Esa carpeta no existe en este equipo.', 404);
  }
  const entries = fs.readdirSync(resolved, { withFileTypes: true });
  const dirs = entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => {
      const folder = path.join(resolved, entry.name);
      return {
        name: entry.name,
        path: folder,
        hasYaml: YAML_NAMES.some((name) => fs.existsSync(path.join(folder, name)))
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const files = entries
    .filter((entry) => entry.isFile() && YAML_NAMES.includes(entry.name.toLowerCase()))
    .map((entry) => entry.name);
  const parent = path.dirname(resolved) === resolved ? null : path.dirname(resolved);
  return {
    path: resolved,
    parent,
    dirs,
    files,
    drives: listDrives(),
    isDataset: files.length > 0
  };
}

function findYaml(root) {
  for (const name of YAML_NAMES) {
    const file = path.join(root, name);
    if (fs.existsSync(file)) return file;
  }
  const nested = fs.readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(root, entry.name));
  for (const folder of nested) {
    for (const name of YAML_NAMES) {
      const file = path.join(folder, name);
      if (fs.existsSync(file)) return file;
    }
  }
  return null;
}

const CONVENTIONAL = {
  train: ['train/images', 'train', 'images/train'],
  val: ['valid/images', 'val/images', 'valid', 'val', 'images/valid', 'images/val'],
  test: ['test/images', 'test', 'images/test']
};

function isImageDir(folder) {
  try {
    return Boolean(folder && fs.existsSync(folder) && fs.statSync(folder).isDirectory());
  } catch {
    return false;
  }
}

function resolveSplit(yamlDir, yaml, key) {
  const relative = String(yaml[key] || '').trim();
  const candidates = [];
  if (relative) {
    candidates.push(path.resolve(yamlDir, relative));
    candidates.push(path.resolve(yamlDir, relative.replace(/^\.\.[/\\]/, '')));
    if (yaml.path) candidates.push(path.resolve(yamlDir, yaml.path, relative));
    candidates.push(path.resolve(yamlDir, '..', relative));
  }
  for (const extra of CONVENTIONAL[key] || []) {
    candidates.push(path.join(yamlDir, extra));
  }
  return candidates.find((candidate) => isImageDir(candidate)) || candidates[0] || null;
}

function listImages(folder) {
  if (!folder || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) return [];
  return fs.readdirSync(folder).filter((file) => IMAGE_EXT.test(file));
}

function labelPathFor(imageDir, imageName) {
  const stem = path.parse(imageName).name;
  const siblings = [
    path.join(imageDir, `${stem}.txt`),
    path.join(path.dirname(imageDir), 'labels', `${stem}.txt`),
    path.join(imageDir.replace(/[/\\]images$/i, '/labels'), `${stem}.txt`)
  ];
  return siblings.find((file) => fs.existsSync(file)) || null;
}

function sampleLabelKinds(imageDir, images, limit = 40) {
  const kinds = [];
  for (const name of images.slice(0, limit)) {
    const label = labelPathFor(imageDir, name);
    if (!label) continue;
    const lines = fs.readFileSync(label, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const kind = classifyLabelLine(line);
      if (kind) kinds.push(kind);
    }
  }
  return kinds;
}

function countBoxes(imageDir, images) {
  let labels = 0;
  let instances = 0;
  for (const name of images) {
    const file = labelPathFor(imageDir, name);
    if (!file) continue;
    labels += 1;
    instances += fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((line) => line.trim()).length;
  }
  return { labels, instances };
}

export function inspectRoboflowDataset(rawPath) {
  const root = path.resolve(String(rawPath || ''));
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw serviceError('Esa carpeta no existe en este equipo.', 404);
  }
  const yamlPath = findYaml(root);
  if (!yamlPath) {
    throw serviceError('No encontré data.yaml. Elige la carpeta que te entrega Roboflow (YOLOv8).', 400);
  }
  const yamlDir = path.dirname(yamlPath);
  const yaml = parseRoboflowYaml(fs.readFileSync(yamlPath, 'utf8'));
  const splits = {};
  for (const key of ['train', 'val', 'test']) {
    const imageDir = resolveSplit(yamlDir, yaml, key);
    const images = listImages(imageDir);
    const counts = countBoxes(imageDir, images);
    splits[key === 'val' ? 'valid' : key] = {
      images: images.length,
      labels: counts.labels,
      instances: counts.instances,
      path: imageDir
    };
  }
  const kinds = sampleLabelKinds(splits.train.path, listImages(splits.train.path));
  const format = summarizeLabelKinds(kinds);
  const warnings = [];
  if (!splits.train.images) warnings.push('No hay imágenes de train.');
  if (!splits.valid.images) warnings.push('No hay imágenes de valid. YOLO necesita un set de validación.');
  if (splits.train.images && splits.train.labels === 0) warnings.push('Las imágenes de train no tienen archivos .txt de etiquetas.');
  if (format.segment && format.detect) {
    warnings.push('Hay cajas y polígonos mezclados. Elige el modo que corresponda a la mayoría.');
  }
  if (!yaml.names.length) warnings.push('data.yaml no lista las clases; se usarán los índices de las etiquetas.');

  return {
    folder: yamlDir,
    yamlPath,
    names: yaml.names,
    classes: yaml.nc || yaml.names.length,
    splits,
    format,
    suggestedTask: format.suggested,
    ready: splits.train.images > 0 && splits.valid.images > 0 && splits.train.labels > 0,
    warnings
  };
}

export function writeResolvedYaml(dataset, destFile) {
  const names = dataset.names.length
    ? `[${dataset.names.map((name) => `'${String(name).replace(/'/g, "''")}'`).join(', ')}]`
    : `[${Array.from({ length: Math.max(dataset.classes, 1) }, (_, index) => `'clase_${index}'`).join(', ')}]`;
  const lines = [
    `path: ${path.dirname(dataset.yamlPath).replace(/\\/g, '/')}`,
    `train: ${dataset.splits.train.path.replace(/\\/g, '/')}`,
    `val: ${dataset.splits.valid.path.replace(/\\/g, '/')}`
  ];
  if (dataset.splits.test.images) lines.push(`test: ${dataset.splits.test.path.replace(/\\/g, '/')}`);
  lines.push(`nc: ${dataset.classes || dataset.names.length || 1}`);
  lines.push(`names: ${names}`);
  fs.writeFileSync(destFile, `${lines.join('\n')}\n`, 'utf8');
  return destFile;
}
