import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { FileSystemModelRepository } from '../src/infrastructure/detection/FileSystemModelRepository.js';
import { FileSystemProjectRepository } from '../src/infrastructure/project/FileSystemProjectRepository.js';

function temporaryDirectory(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'agrovision-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('FileSystemModelRepository descubre y resuelve pesos best.pt', (t) => {
  const root = temporaryDirectory(t);
  const runs = path.join(root, 'runs');
  const weights = path.join(runs, 'modelo_v2', 'weights');
  const directModel = path.join(root, 'best.pt');
  fs.mkdirSync(weights, { recursive: true });
  fs.writeFileSync(path.join(weights, 'best.pt'), 'fixture');
  fs.writeFileSync(directModel, 'fixture-direct');

  const repository = new FileSystemModelRepository({
    weeds: {
      label: 'Malezas',
      color: '#2563eb',
      tasks: {
        segmentation: {
          runsDirectory: runs,
          directModels: { best: directModel }
        }
      }
    }
  });

  assert.deepEqual(repository.list()[0].tasks.segmentation, ['modelo_v2', 'best']);
  assert.equal(
    repository.resolve({ model: 'weeds', task: 'segmentation', version: 'modelo_v2' }),
    path.join(weights, 'best.pt')
  );
  assert.equal(
    repository.resolve({ model: 'weeds', task: 'segmentation', version: 'best' }),
    directModel
  );
  assert.equal(repository.colorFor('weeds'), '#2563eb');
});

test('FileSystemProjectRepository informa ortomosaico y teselas', (t) => {
  const datasets = temporaryDirectory(t);
  const project = path.join(datasets, 'Lote 1');
  fs.mkdirSync(path.join(project, 'odm_orthophoto'), { recursive: true });
  fs.mkdirSync(path.join(project, 'poligonos'), { recursive: true });
  fs.writeFileSync(path.join(project, 'odm_orthophoto', 'odm_orthophoto.original.tif'), '');
  fs.writeFileSync(path.join(project, 'poligonos', 'tile_r1_c1.jpg'), '');

  const repository = new FileSystemProjectRepository(datasets);
  assert.deepEqual(repository.list(), [{
    name: 'Lote 1',
    hasImages: false,
    hasOrtho: true,
    hasPolygons: true
  }]);
});

test('FileSystemProjectRepository renombra la carpeta del proyecto', (t) => {
  const datasets = temporaryDirectory(t);
  const repository = new FileSystemProjectRepository(datasets);
  repository.create('Lote Norte');
  fs.writeFileSync(path.join(datasets, 'Lote Norte', 'nota.txt'), 'ok');

  const renamed = repository.rename('Lote Norte', 'Lote Sur');

  assert.equal(renamed.name, 'Lote Sur');
  assert.equal(fs.existsSync(path.join(datasets, 'Lote Norte')), false);
  assert.equal(fs.readFileSync(path.join(datasets, 'Lote Sur', 'nota.txt'), 'utf8'), 'ok');
  repository.create('Otro');
  assert.throws(() => repository.rename('Lote Sur', 'Otro'), /Ya existe un proyecto/);
});
