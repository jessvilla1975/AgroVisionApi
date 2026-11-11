import { getDetectionResult } from '../../detection/api/detectionApi';
import { listModelResults } from '../../modelResults/api/modelResultsApi';
import { listProjects } from '../../projects/api/projectApi';

const KNOWN_COLORS = {
  piedras: '#e6194b',
  piedra: '#e6194b',
  stones: '#e6194b',
  malezas: '#2563eb',
  maleza: '#2563eb',
  weeds: '#2563eb',
  estres: '#f59e0b',
  stress: '#f59e0b',
  personalizados: '#a78bfa',
  custom: '#a78bfa'
};

export const CONFIDENCE_BUCKETS = [
  { label: 'Menos de 50%', short: '<50%' },
  { label: '50% a 70%', short: '50–70%' },
  { label: '70% a 85%', short: '70–85%' },
  { label: '85% a 100%', short: '85–100%' }
];

function plain(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function colorFor(name, fallback) {
  return KNOWN_COLORS[plain(name)] || fallback || '#1fbf8b';
}

function bucketIndex(confidence) {
  if (confidence < 0.5) return 0;
  if (confidence < 0.7) return 1;
  if (confidence < 0.85) return 2;
  return 3;
}

function emptyClass(name, color) {
  return { name, count: 0, confSum: 0, color, confidence: [0, 0, 0, 0] };
}

export function summarizeDetections(data) {
  const detections = data?.detections || [];
  const classes = new Map();
  let confSum = 0;
  let confCount = 0;
  const tiles = new Set();

  for (const detection of detections) {
    const name = detection.model_label || detection.class_name || 'Sin etiqueta';
    const entry = classes.get(name) || emptyClass(name, colorFor(name, detection.color));
    entry.count += 1;
    const confidence = Number(detection.confidence);
    if (Number.isFinite(confidence)) {
      entry.confSum += confidence;
      entry.confidence[bucketIndex(confidence)] += 1;
      confSum += confidence;
      confCount += 1;
    }
    if (detection.tile) tiles.add(detection.tile);
    classes.set(name, entry);
  }

  return {
    total: data?.total_detections || detections.length,
    avgConf: confCount ? confSum / confCount : 0,
    tiles: tiles.size,
    classes: [...classes.values()]
      .map(({ confSum: sum, ...item }) => ({
        ...item,
        avgConf: item.count ? sum / item.count : 0
      }))
      .sort((a, b) => b.count - a.count)
  };
}

function bestRun(runs) {
  const detection = runs.filter((run) => run.taskKey === 'detection');
  const pool = detection.length ? detection : runs;
  return pool.reduce((best, run) => (
    (run.best?.mAP50 ?? -1) > (best.best?.mAP50 ?? -1) ? run : best
  ));
}

export function summarizeModels(catalog) {
  const runs = catalog?.runs || [];
  return (catalog?.categories || []).map((category) => {
    const own = runs.filter((run) => run.category === category.id);
    const best = own.length ? bestRun(own) : null;
    return {
      id: category.id,
      label: category.label,
      color: category.color,
      runs: own.length,
      best: best ? {
        name: best.name,
        taskKey: best.taskKey,
        category: best.category,
        epochs: best.epochs,
        bestEpoch: best.bestEpoch,
        mAP50: best.best?.mAP50 ?? null,
        mAP50_95: best.best?.mAP50_95 ?? null,
        precision: best.best?.precision ?? null,
        recall: best.best?.recall ?? null
      } : null
    };
  });
}

export async function loadDashboardSnapshot() {
  const [projects, catalog] = await Promise.all([
    listProjects(),
    listModelResults().catch(() => ({ categories: [], runs: [] }))
  ]);
  const detections = await Promise.all(
    projects.map((project) =>
      getDetectionResult(project.name)
        .then((data) => summarizeDetections(data))
        .catch(() => summarizeDetections(null))
    )
  );

  return {
    projects: projects.map((project, index) => ({
      name: project.name,
      hasOrtho: Boolean(project.hasOrtho),
      hasPolygons: Boolean(project.hasPolygons),
      ...detections[index]
    })),
    models: summarizeModels(catalog)
  };
}
