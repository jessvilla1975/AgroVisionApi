import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildRunName,
  classifyLabelLine,
  estimateEta,
  normalizeTrainingConfig,
  parseRoboflowYaml,
  summarizeLabelKinds
} from '../src/domain/customTraining/CustomTrainingConfig.js';
import { inspectRoboflowDataset, writeResolvedYaml } from '../src/infrastructure/customTraining/RoboflowDataset.js';

const YAML = `
path: .
train: train/images
val: valid/images
test: test/images
nc: 2
names: ['estres', 'sano']
`;

function writeDataset(root, { train = 3, valid = 2, test = 1, polygon = false } = {}) {
  for (const split of ['train', 'valid', 'test']) {
    fs.mkdirSync(path.join(root, split, 'images'), { recursive: true });
    fs.mkdirSync(path.join(root, split, 'labels'), { recursive: true });
  }
  fs.writeFileSync(path.join(root, 'data.yaml'), YAML);
  const counts = { train, valid, test };
  for (const [split, count] of Object.entries(counts)) {
    for (let index = 0; index < count; index += 1) {
      const name = `${split}_${index}.jpg`;
      fs.writeFileSync(path.join(root, split, 'images', name), 'img');
      const line = polygon ? '0 0.1 0.1 0.9 0.1 0.9 0.9 0.1 0.9' : '0 0.5 0.5 0.2 0.2';
      fs.writeFileSync(path.join(root, split, 'labels', `${split}_${index}.txt`), `${line}\n`);
    }
  }
}

test('parseRoboflowYaml lee names en lista y splits', () => {
  const parsed = parseRoboflowYaml(YAML);
  assert.equal(parsed.nc, 2);
  assert.deepEqual(parsed.names, ['estres', 'sano']);
  assert.equal(parsed.train, 'train/images');
  assert.equal(parsed.val, 'valid/images');
});

test('classifyLabelLine distingue caja de polígono', () => {
  assert.equal(classifyLabelLine('0 0.5 0.5 0.2 0.3'), 'detect');
  assert.equal(classifyLabelLine('0 0.1 0.1 0.2 0.1 0.2 0.2'), 'segment');
  assert.equal(summarizeLabelKinds(['segment', 'segment', 'detect']).suggested, 'segment');
});

test('normalizeTrainingConfig valida carpeta y acota parámetros', () => {
  assert.throws(() => normalizeTrainingConfig({}), /carpeta/);
  const config = normalizeTrainingConfig({
    folder: 'C:\\datos\\roboflow',
    epochs: 5000,
    batch: 0,
    optimizer: 'Nope',
    device: '0',
    task: 'segment',
    size: 'l'
  });
  assert.equal(config.epochs, 1000);
  assert.equal(config.batch, 1);
  assert.equal(config.optimizer, 'AdamW');
  assert.equal(config.task, 'segment');
  assert.equal(config.size, 'l');
  assert.throws(() => normalizeTrainingConfig({ folder: 'x', device: 'gpu' }), /dispositivo/);
});

test('buildRunName y estimateEta', () => {
  const name = buildRunName({ category: 'stress', task: 'detect', size: 'm', stamp: '20261025_2210', alias: 'Lote A!' });
  assert.match(name, /^stress_detect_m_Lote_A_20261025_2210$/);
  assert.equal(estimateEta([40, 42, 38], 3, 10), 40 * 7);
  assert.equal(estimateEta([], 1, 10), null);
});

test('inspectRoboflowDataset cuenta imágenes y sugiere bounding box', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agrovision-rf-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  writeDataset(root);
  const dataset = inspectRoboflowDataset(root);
  assert.equal(dataset.ready, true);
  assert.equal(dataset.classes, 2);
  assert.equal(dataset.splits.train.images, 3);
  assert.equal(dataset.splits.valid.instances, 2);
  assert.equal(dataset.suggestedTask, 'detect');
  const yaml = writeResolvedYaml(dataset, path.join(root, 'resolved.yaml'));
  const text = fs.readFileSync(yaml, 'utf8');
  assert.match(text, /names: \['estres', 'sano'\]/);
  assert.match(text, /train: /);
});

test('inspectRoboflowDataset sugiere segmentación si las etiquetas son polígonos', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agrovision-rf-seg-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  writeDataset(root, { polygon: true });
  const dataset = inspectRoboflowDataset(root);
  assert.equal(dataset.suggestedTask, 'segment');
  assert.equal(dataset.format.segment > 0, true);
});

test('inspectRoboflowDataset entiende ../train/images de Roboflow', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agrovision-rf-dotdot-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  writeDataset(root);
  fs.writeFileSync(path.join(root, 'data.yaml'), [
    'train: ../train/images',
    'val: ../valid/images',
    'test: ../test/images',
    'nc: 1',
    "names: ['stress']",
    ''
  ].join('\n'));
  const dataset = inspectRoboflowDataset(root);
  assert.equal(dataset.ready, true);
  assert.equal(dataset.splits.train.images, 3);
  assert.equal(dataset.splits.valid.images, 2);
  assert.ok(dataset.splits.train.path.endsWith(path.join('train', 'images')));
});

test('inspectRoboflowDataset falla si no hay data.yaml', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agrovision-rf-empty-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.throws(() => inspectRoboflowDataset(root), /data\.yaml/);
});
