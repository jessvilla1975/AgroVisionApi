import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { FileSystemModelRepository } from '../src/infrastructure/detection/FileSystemModelRepository.js';
import { FileSystemProcessLogRepository } from '../src/infrastructure/logging/FileSystemProcessLogRepository.js';
import { FileSystemProjectRepository } from '../src/infrastructure/project/FileSystemProjectRepository.js';
import { ProcessLogEntry } from '../src/domain/logging/ProcessLogEntry.js';
import { RecordProcessLog } from '../src/application/logging/RecordProcessLog.js';
import { resolveOdmQuality, listOdmQualities } from '../src/domain/odm/OdmQuality.js';
import { TileSpec } from '../src/domain/tiling/TileSpec.js';
import { DatasetLayout } from '../src/infrastructure/filesystem/DatasetLayout.js';
import { JobSupervisor } from '../src/infrastructure/jobs/JobSupervisor.js';
import { ModelDetectionStore } from '../src/infrastructure/detection/ModelDetectionStore.js';
import { GetStonesDetectionResult } from '../src/application/detection/DetectionUseCases.js';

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

test('FileSystemProcessLogRepository persiste entradas por origen y proyecto', (t) => {
  const logsRoot = temporaryDirectory(t);
  const repository = new FileSystemProcessLogRepository(logsRoot);
  const recorder = new RecordProcessLog(repository);
  const occurredAt = new Date('2026-09-28T15:00:00.000Z');

  recorder.execute({
    source: 'preprocess',
    level: 'error',
    message: 'Python no encontrado',
    project: 'Lote Norte'
  });
  repository.append(new ProcessLogEntry({
    source: 'preprocess',
    level: 'info',
    message: 'Iniciando',
    project: 'Lote Norte',
    occurredAt
  }));

  const logPath = path.join(logsRoot, 'preprocess', 'Lote Norte.log');
  const content = fs.readFileSync(logPath, 'utf8');
  assert.match(content, /\[ERROR\] Python no encontrado/);
  assert.match(content, /2026-09-28T15:00:00.000Z \[INFO\] Iniciando/);
  assert.throws(() => new ProcessLogEntry({ source: 'preprocess', message: '' }), /Mensaje de log requerido/);
});

test('DatasetLayout resuelve ortomosaico original si existe', (t) => {
  const datasets = temporaryDirectory(t);
  const project = path.join(datasets, 'Lote');
  fs.mkdirSync(path.join(project, 'odm_orthophoto'), { recursive: true });
  fs.writeFileSync(path.join(project, 'odm_orthophoto', 'odm_orthophoto.original.tif'), 'tif');
  const layout = new DatasetLayout(datasets);
  assert.equal(
    layout.resolveOrthophotoPath('Lote'),
    path.join(project, 'odm_orthophoto', 'odm_orthophoto.original.tif')
  );
});

test('ModelDetectionStore lee piedras y despoblación sin I/O en el router', (t) => {
  const datasets = temporaryDirectory(t);
  const layout = new DatasetLayout(datasets);
  const store = new ModelDetectionStore({ layout, jobs: new JobSupervisor() });
  fs.mkdirSync(layout.join('Lote', 'detecciones_piedras'), { recursive: true });
  fs.writeFileSync(
    layout.join('Lote', 'detecciones_piedras', 'detections.json'),
    JSON.stringify({ total_detections: 2, detections: [{ tile: 'a.jpg' }, { tile: 'b.jpg' }] })
  );

  const stones = new GetStonesDetectionResult(store).execute('Lote');
  assert.equal(stones.total_detections, 2);
  assert.equal(store.readDespoblacion('Lote').regions, 0);
  assert.equal(store.resolveStonesOverlay('Lote'), null);
  fs.mkdirSync(layout.join('Lote', 'detecciones_modelo', 'runs', 'stones'), { recursive: true });
  fs.writeFileSync(layout.join('Lote', 'detecciones_modelo', 'runs', 'stones', 'detections.json'), '{}');
  store.clearModelDetections('Lote');
  assert.equal(fs.existsSync(layout.join('Lote', 'detecciones_modelo')), false);
});
