import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseResultsCsv, summarizeRun } from '../src/domain/modelResults/RunMetrics.js';
import { parseReviewCsv, summarizeReview } from '../src/domain/modelResults/ReviewSummary.js';
import { FileSystemModelResults } from '../src/infrastructure/modelResults/FileSystemModelResults.js';

const CSV = [
  'epoch,train/box_loss,metrics/precision(B),metrics/recall(B),metrics/mAP50(B),metrics/mAP50-95(B),val/box_loss',
  '1,1.5,0.2,0.3,0.25,0.10,1.6',
  '2,1.2,0.7,0.6,0.80,0.35,1.3',
  '3,1.0,0.8,0.5,0.82,0.30,1.4'
].join('\n');

test('summarizeRun elige la época con el mismo criterio que best.pt', () => {
  const summary = summarizeRun(parseResultsCsv(CSV));
  assert.equal(summary.task, 'detection');
  assert.equal(summary.epochs, 3);
  assert.equal(summary.bestEpoch, 2);
  assert.deepEqual(summary.best, { precision: 0.7, recall: 0.6, mAP50: 0.8, mAP50_95: 0.35 });
  assert.deepEqual(summary.series.mAP50, [0.25, 0.8, 0.82]);
  assert.deepEqual(summary.series['val/box_loss'], [1.6, 1.3, 1.4]);
});

test('parseReviewCsv resume aciertos, no vistas y falsos', () => {
  const images = parseReviewCsv([
    'split,archivo,recorte_original,etiquetas,aciertos,no_vistas,falsos,imagen',
    'valid,a.jpg,a,4,3,1,0,imagenes/a.jpg',
    'train,b.jpg,b,2,0,2,1,imagenes/b.jpg'
  ].join('\n'));
  assert.equal(images.length, 2);
  assert.deepEqual(images[0].kinds, ['aciertos', 'no_vistas']);
  const summary = summarizeReview(images);
  assert.equal(summary.aciertos, 3);
  assert.equal(summary.falsos, 1);
  assert.equal(summary.withNoVistas, 2);
});

test('FileSystemModelResults lista entrenamientos y no sale de la carpeta', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agrovision-results-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const runDir = path.join(root, 'runs', 'stress_v1');
  fs.mkdirSync(path.join(runDir, 'weights'), { recursive: true });
  fs.writeFileSync(path.join(runDir, 'results.csv'), CSV);
  fs.writeFileSync(path.join(runDir, 'results.png'), 'png');
  fs.writeFileSync(path.join(runDir, 'args.yaml'), 'model: yolov8m.pt\nepochs: 120\nimgsz: 512\nmosaic: 0.5\nclose_mosaic: 10\n');
  fs.writeFileSync(path.join(runDir, 'weights', 'best.pt'), 'pt');
  fs.mkdirSync(path.join(runDir, 'revision_etiquetas', 'imagenes'), { recursive: true });
  fs.writeFileSync(
    path.join(runDir, 'revision_etiquetas', 'resumen.csv'),
    'split,archivo,recorte_original,etiquetas,aciertos,no_vistas,falsos,imagen\nvalid,a.jpg,a,2,1,1,1,imagenes/a.jpg\n'
  );
  fs.writeFileSync(path.join(runDir, 'revision_etiquetas', 'imagenes', 'a.jpg'), 'jpg');
  fs.writeFileSync(path.join(root, 'secreto.png'), 'x');

  const results = new FileSystemModelResults({
    stress: { label: 'Estrés', color: '#f59e0b', tasks: { detection: path.join(root, 'runs') } }
  });
  const { runs } = results.list();
  assert.equal(runs.length, 1);
  assert.equal(runs[0].best.mAP50, 0.8);
  assert.equal(runs[0].plannedEpochs, 120);
  assert.equal(runs[0].hyperparameters.imgsz, 512);
  assert.equal(runs[0].hyperparameters.mosaic, 0.5);
  assert.equal(runs[0].hyperparameters.close_mosaic, 10);
  assert.deepEqual(runs[0].plots, ['results.png']);
  assert.ok(results.detail('stress', 'detection', 'stress_v1').series);
  assert.equal(runs[0].review.exists, true);
  assert.equal(runs[0].review.falsos, 1);
  assert.ok(results.resolveFile('stress', 'detection', 'stress_v1', 'results.png'));
  assert.ok(results.resolveFile('stress', 'detection', 'stress_v1', 'revision_etiquetas/imagenes/a.jpg'));
  assert.equal(results.resolveFile('stress', 'detection', 'stress_v1', '../../secreto.png'), null);
  assert.equal(results.detail('stress', 'detection', '..'), null);
});
