import fs from 'fs';
import path from 'path';
import { parseResultsCsv, parseSimpleYaml, summarizeRun } from '../../domain/modelResults/RunMetrics.js';
import { parseReviewCsv, summarizeReview } from '../../domain/modelResults/ReviewSummary.js';

const VIEWABLE = /\.(png|jpe?g|html|csv)$/i;
const HYPERPARAMETERS = [
  'imgsz', 'batch', 'epochs', 'patience', 'optimizer',
  'lr0', 'lrf', 'momentum', 'weight_decay', 'warmup_epochs', 'cos_lr',
  'mosaic', 'close_mosaic', 'scale', 'translate', 'degrees',
  'hsv_h', 'hsv_s', 'hsv_v', 'fliplr', 'flipud', 'erasing'
];
const TEXT_HYPERPARAMETERS = new Set(['optimizer', 'cos_lr']);

function hyperparameterValue(key, raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return undefined;
  if (TEXT_HYPERPARAMETERS.has(key)) return String(raw);
  const numeric = Number(raw);
  return Number.isFinite(numeric) ? numeric : String(raw);
}

function hyperparametersOf(args) {
  const values = {};
  for (const key of HYPERPARAMETERS) {
    const value = hyperparameterValue(key, args[key]);
    if (value !== undefined) values[key] = value;
  }
  return values;
}
const PLOT_ORDER = [
  'results.png',
  'confusion_matrix_normalized.png',
  'confusion_matrix.png',
  'BoxPR_curve.png',
  'MaskPR_curve.png',
  'BoxF1_curve.png',
  'MaskF1_curve.png',
  'BoxP_curve.png',
  'BoxR_curve.png',
  'labels.jpg',
  'val_batch0_labels.jpg',
  'val_batch0_pred.jpg'
];

function runsDirectoryOf(taskConfig) {
  return typeof taskConfig === 'string' ? taskConfig : taskConfig?.runsDirectory;
}

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

export class FileSystemModelResults {
  constructor(definitions) {
    this.definitions = definitions;
  }

  directories() {
    const out = [];
    for (const [category, definition] of Object.entries(this.definitions)) {
      for (const [task, taskConfig] of Object.entries(definition.tasks || {})) {
        const directory = runsDirectoryOf(taskConfig);
        if (directory) out.push({ category, label: definition.label, color: definition.color, task, directory });
      }
    }
    return out;
  }

  readRun(entry, runName, withSeries) {
    const runDir = path.join(entry.directory, runName);
    const csvPath = path.join(runDir, 'results.csv');
    if (!fs.existsSync(csvPath)) return null;
    const summary = summarizeRun(parseResultsCsv(fs.readFileSync(csvPath, 'utf8')));
    if (!summary) return null;
    const args = fs.existsSync(path.join(runDir, 'args.yaml'))
      ? parseSimpleYaml(fs.readFileSync(path.join(runDir, 'args.yaml'), 'utf8'))
      : {};
    const meta = readJson(path.join(runDir, 'agrovision-model.json'));
    const stat = fs.statSync(csvPath);
    const files = fs.readdirSync(runDir).filter((file) => VIEWABLE.test(file));
    const plots = [
      ...PLOT_ORDER.filter((file) => files.includes(file)),
      ...files.filter((file) => /\.(png|jpe?g)$/i.test(file) && !PLOT_ORDER.includes(file) && !/^train_batch/i.test(file))
    ];
    const run = {
      id: `${entry.category}/${entry.task}/${runName}`,
      category: entry.category,
      categoryLabel: entry.label,
      taskKey: entry.task,
      task: summary.task,
      name: runName,
      epochs: summary.epochs,
      plannedEpochs: Number(args.epochs) || null,
      bestEpoch: summary.bestEpoch,
      best: summary.best,
      bestBox: summary.bestBox,
      last: summary.last,
      hasWeights: fs.existsSync(path.join(runDir, 'weights', 'best.pt')),
      dataset: meta?.dataset || args.data || null,
      baseModel: meta?.base_model || (args.model ? path.basename(args.model) : null),
      imgsz: Number(args.imgsz) || null,
      optimizer: args.optimizer || null,
      hyperparameters: hyperparametersOf(args),
      sourceProject: meta?.sourceProject || null,
      official: meta?.metrics || null,
      trainImages: meta?.train_images ?? null,
      validImages: meta?.valid_images ?? null,
      testImages: meta?.test_images ?? null,
      testMetrics: meta?.test_metrics || null,
      updatedAt: stat.mtime.toISOString(),
      plots,
      review: this.reviewSummary(runDir),
      reviewPage: fs.existsSync(path.join(runDir, 'revision_etiquetas', 'index.html'))
        ? 'revision_etiquetas/index.html'
        : null
    };
    if (withSeries) run.series = summary.series;
    return run;
  }

  list() {
    const runs = [];
    for (const entry of this.directories()) {
      if (!fs.existsSync(entry.directory)) continue;
      for (const runName of fs.readdirSync(entry.directory)) {
        const runDir = path.join(entry.directory, runName);
        if (!fs.statSync(runDir).isDirectory()) continue;
        const run = this.readRun(entry, runName, false);
        if (run) runs.push(run);
      }
    }
    const categories = Object.entries(this.definitions).map(([id, definition]) => ({
      id,
      label: definition.label,
      color: definition.color
    }));
    return { categories, runs };
  }

  reviewDir(runDir) {
    return path.join(runDir, 'revision_etiquetas');
  }

  readReviewImages(runDir) {
    const csvPath = path.join(this.reviewDir(runDir), 'resumen.csv');
    if (!fs.existsSync(csvPath)) return [];
    return parseReviewCsv(fs.readFileSync(csvPath, 'utf8'));
  }

  reviewSummary(runDir) {
    return summarizeReview(this.readReviewImages(runDir));
  }

  review(category, task, runName) {
    const entry = this.findEntry(category, task);
    if (!entry || !/^[\w.-]+$/.test(runName)) return null;
    const runDir = path.join(entry.directory, runName);
    if (!fs.existsSync(runDir)) return null;
    const images = this.readReviewImages(runDir);
    const meta = readJson(path.join(runDir, 'agrovision-model.json')) || {};
    const args = fs.existsSync(path.join(runDir, 'args.yaml'))
      ? parseSimpleYaml(fs.readFileSync(path.join(runDir, 'args.yaml'), 'utf8'))
      : {};
    return {
      summary: summarizeReview(images),
      images,
      canGenerate: Boolean(
        fs.existsSync(path.join(runDir, 'weights', 'best.pt'))
        && (meta.dataset || args.data)
      ),
      dataset: meta.dataset || args.data || null,
      imgsz: Number(meta.imgsz || args.imgsz) || 640
    };
  }

  findEntry(category, task) {
    return this.directories().find((entry) => entry.category === category && entry.task === task) || null;
  }

  detail(category, task, runName) {
    const entry = this.findEntry(category, task);
    if (!entry || !/^[\w.-]+$/.test(runName)) return null;
    return this.readRun(entry, runName, true);
  }

  /** Solo entrega archivos dentro de la carpeta del entrenamiento. */
  resolveFile(category, task, runName, relativePath) {
    const entry = this.findEntry(category, task);
    if (!entry || !/^[\w.-]+$/.test(runName) || !VIEWABLE.test(relativePath || '')) return null;
    const runDir = path.resolve(entry.directory, runName);
    const target = path.resolve(runDir, relativePath);
    if (!target.startsWith(runDir + path.sep) || !fs.existsSync(target)) return null;
    return target;
  }
}
