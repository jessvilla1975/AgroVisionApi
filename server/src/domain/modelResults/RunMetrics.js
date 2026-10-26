const BOX = {
  precision: 'metrics/precision(B)',
  recall: 'metrics/recall(B)',
  mAP50: 'metrics/mAP50(B)',
  mAP50_95: 'metrics/mAP50-95(B)'
};

const MASK = {
  precision: 'metrics/precision(M)',
  recall: 'metrics/recall(M)',
  mAP50: 'metrics/mAP50(M)',
  mAP50_95: 'metrics/mAP50-95(M)'
};

const LOSSES = ['train/box_loss', 'train/cls_loss', 'train/dfl_loss', 'val/box_loss', 'val/cls_loss', 'val/dfl_loss'];

export function parseResultsCsv(text) {
  const lines = String(text || '').split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) return [];
  const header = lines[0].split(',').map((name) => name.trim());
  return lines.slice(1).map((line) => {
    const values = line.split(',');
    const row = {};
    header.forEach((name, index) => {
      const value = Number(values[index]);
      row[name] = Number.isFinite(value) ? value : null;
    });
    return row;
  });
}

function pick(row, keys) {
  const out = {};
  for (const [name, key] of Object.entries(keys)) out[name] = row[key] ?? null;
  return out;
}

function round(value) {
  return value === null || value === undefined ? null : Math.round(value * 10000) / 10000;
}

function fitness(metrics) {
  if (metrics.mAP50 === null || metrics.mAP50_95 === null) return -1;
  return 0.1 * metrics.mAP50 + 0.9 * metrics.mAP50_95;
}

/** Resume un results.csv de Ultralytics. La mejor época sigue el mismo criterio que best.pt. */
export function summarizeRun(rows) {
  if (!rows.length) return null;
  const segmentation = MASK.mAP50 in rows[0];
  const keys = segmentation ? MASK : BOX;
  let bestRow = rows[0];
  for (const row of rows) {
    if (fitness(pick(row, keys)) > fitness(pick(bestRow, keys))) bestRow = row;
  }
  const best = pick(bestRow, keys);
  const lastRow = rows[rows.length - 1];
  return {
    task: segmentation ? 'segmentation' : 'detection',
    epochs: rows.length,
    bestEpoch: bestRow.epoch ?? rows.indexOf(bestRow) + 1,
    best: Object.fromEntries(Object.entries(best).map(([name, value]) => [name, round(value)])),
    bestBox: segmentation
      ? Object.fromEntries(Object.entries(pick(bestRow, BOX)).map(([name, value]) => [name, round(value)]))
      : null,
    last: Object.fromEntries(Object.entries(pick(lastRow, keys)).map(([name, value]) => [name, round(value)])),
    series: {
      epoch: rows.map((row, index) => row.epoch ?? index + 1),
      precision: rows.map((row) => round(row[keys.precision])),
      recall: rows.map((row) => round(row[keys.recall])),
      mAP50: rows.map((row) => round(row[keys.mAP50])),
      mAP50_95: rows.map((row) => round(row[keys.mAP50_95])),
      ...Object.fromEntries(LOSSES.filter((key) => key in rows[0]).map((key) => [key, rows.map((row) => round(row[key]))]))
    }
  };
}

export function parseSimpleYaml(text) {
  const out = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z_][\w]*):\s*(.*)$/);
    if (!match) continue;
    out[match[1]] = match[2].replace(/^['"]|['"]$/g, '').trim();
  }
  return out;
}
