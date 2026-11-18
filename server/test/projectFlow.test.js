import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Credentials } from '../src/domain/auth/Credentials.js';
import { ProcessLogEntry } from '../src/domain/logging/ProcessLogEntry.js';
import { ProjectName } from '../src/domain/project/ProjectName.js';
import { buildPreprocessSettings } from '../src/domain/preprocessing/PreprocessSettings.js';
import { parseResultsCsv, parseSimpleYaml, summarizeRun } from '../src/domain/modelResults/RunMetrics.js';
import { parseReviewCsv } from '../src/domain/modelResults/ReviewSummary.js';
import { ProjectCatalog } from '../src/application/project/ProjectCatalog.js';
import { DetectionModelCatalog } from '../src/application/detection/DetectionModelCatalog.js';
import { RecordProcessLog } from '../src/application/logging/RecordProcessLog.js';
import { GetModelRunDetail } from '../src/application/modelResults/ModelResultsUseCases.js';
import { EnsureProjectPolygons, SplitProjectTiles } from '../src/application/tiling/TilingUseCases.js';
import { StartOdmProcess } from '../src/application/odm/OdmUseCases.js';
import { ReplaceOrthophoto } from '../src/application/project/ReplaceOrthophoto.js';
import { createModelDefinitions } from '../src/config/modelDefinitions.js';
import { sendDomainError } from '../src/interfaces/http/httpError.js';
import { createAuthRouter } from '../src/interfaces/http/authRouter.js';
import { removeDirRobust } from '../src/infrastructure/filesystem/DirectoryCleanup.js';
import { DatasetLayout } from '../src/infrastructure/filesystem/DatasetLayout.js';

test('Credentials exige usuario y contraseña', () => {
  assert.equal(new Credentials(' admin ', 'admin').username, 'admin');
  assert.throws(() => new Credentials('admin', ''), /requeridos/);
  assert.throws(() => new Credentials('  ', 'admin'), /requeridos/);
});

test('ProjectName limita la longitud y rechaza rutas', () => {
  assert.equal(new ProjectName('Lote_01.norte').toString(), 'Lote_01.norte');
  assert.throws(() => new ProjectName('a'.repeat(101)), /100 caracteres/);
  assert.throws(() => new ProjectName('lote/norte'), /no permitidos/);
  assert.throws(() => new ProjectName('lote..norte'), /no permitidos/);
});

test('ProcessLogEntry normaliza nivel y proyecto', () => {
  const entry = new ProcessLogEntry({
    source: ' deteccion ',
    level: 'WARN',
    message: ' tesela 3 ',
    project: '  lote  ',
    occurredAt: '2026-11-16T12:00:00.000Z'
  });
  assert.equal(entry.level, 'warn');
  assert.equal(entry.project, 'lote');
  assert.equal(entry.occurredAt.toISOString(), '2026-11-16T12:00:00.000Z');
  assert.throws(() => new ProcessLogEntry({ source: 'deteccion', message: 'ok', level: 'fatal' }), /no permitido/);
  assert.throws(() => new ProcessLogEntry({ source: '', message: 'ok' }), /Origen de log/);
});

test('buildPreprocessSettings conserva el color de malezas y fuerza los pasos de piedras', () => {
  const weeds = buildPreprocessSettings({
    pipeline: 'malezas',
    exposure: 1,
    contrast: 11,
    saturation: 169,
    intensity: 107,
    hue: -18
  });
  assert.equal(weeds.exposure, 1);
  assert.equal(weeds.hue, -18);
  assert.equal(weeds.outputFormat, 'jpeg');

  const stones = buildPreprocessSettings({
    pipeline: 'piedras',
    outputFormat: 'bmp',
    steps: { otsu_after_lab: true }
  });
  assert.equal(stones.outputFormat, 'jpeg');
  assert.equal(stones.steps.otsu_after_lab, false);
  assert.equal(stones.steps.lab_l_after_piedras, false);
});

test('summarizeRun usa las métricas de máscara y descarta un csv vacío', () => {
  assert.equal(summarizeRun(parseResultsCsv('')), null);
  const csv = [
    'epoch,metrics/precision(M),metrics/recall(M),metrics/mAP50(M),metrics/mAP50-95(M),metrics/mAP50(B)',
    '1,0.4,0.4,0.90,0.10,0.20',
    '2,0.6,0.5,0.50,0.40,0.70'
  ].join('\n');
  const summary = summarizeRun(parseResultsCsv(csv));
  assert.equal(summary.task, 'segmentation');
  assert.equal(summary.bestEpoch, 2);
  assert.equal(summary.best.mAP50, 0.5);
  assert.equal(summary.bestBox.mAP50, 0.7);
});

test('parseSimpleYaml y parseReviewCsv ignoran filas sin imagen', () => {
  assert.deepEqual(parseSimpleYaml("epochs: '120'\nimgsz: 512\n# nota"), { epochs: '120', imgsz: '512' });
  const rows = parseReviewCsv([
    'split,archivo,etiquetas,aciertos,no_vistas,falsos,imagen',
    'valid,a.jpg,1,1,0,0,',
    'valid,b.jpg,1,0,0,1,imagenes/b.jpg'
  ].join('\n'));
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].kinds, ['falsos']);
});

test('ProjectCatalog valida el nombre antes de tocar el repositorio', async () => {
  const created = [];
  const catalog = new ProjectCatalog({
    create: async (name) => created.push(name),
    rename: async (current, next) => ({ current, next }),
    list: async () => ['lote']
  });
  await catalog.create('  Lote Norte  ');
  assert.deepEqual(created, ['Lote Norte']);
  assert.throws(() => catalog.rename('lote', '../otro'), /no permitidos/);
  assert.deepEqual(await catalog.list(), ['lote']);
});

test('DetectionModelCatalog resuelve etiqueta y color solo con una selección válida', () => {
  const catalog = new DetectionModelCatalog({
    list: () => [{ id: 'weeds' }],
    resolve: (selection) => `/models/${selection.model}/${selection.version}/best.pt`,
    labelFor: () => 'Malezas',
    colorFor: () => '#2563eb'
  });
  assert.deepEqual(catalog.list(), [{ id: 'weeds' }]);
  const resolved = catalog.resolve({ model: 'weeds', task: 'detection', version: 'weeds_v1.0.8' });
  assert.equal(resolved.path, '/models/weeds/weeds_v1.0.8/best.pt');
  assert.equal(resolved.label, 'Malezas');
  assert.equal(resolved.color, '#2563eb');
  assert.throws(() => catalog.resolve({ model: 'weeds/../stones', task: 'detection', version: 'v1' }), /no es válida/);
});

test('RecordProcessLog no persiste un mensaje vacío', () => {
  const stored = [];
  const recorder = new RecordProcessLog({ append: (entry) => stored.push(entry) });
  const entry = recorder.execute({ source: 'preprocess', level: 'info', message: 'tesela lista', project: 'estres' });
  assert.equal(entry.project, 'estres');
  assert.equal(stored.length, 1);
  assert.throws(() => recorder.execute({ source: 'preprocess', message: '   ' }), /Mensaje de log/);
  assert.equal(stored.length, 1);
});

test('GetModelRunDetail responde 404 cuando la corrida no existe', () => {
  const useCase = new GetModelRunDetail({
    detail: (category, task, name) => (name === 'stress_v1.1.5' ? { category, task, name } : null)
  });
  assert.equal(useCase.execute('stress', 'detection', 'stress_v1.1.5').name, 'stress_v1.1.5');
  assert.throws(
    () => useCase.execute('stress', 'detection', 'no-existe'),
    (error) => error.status === 404 && /no encontrado/.test(error.message)
  );
});

test('SplitProjectTiles normaliza tamaño y formato antes de partir el lote', async () => {
  const calls = [];
  const splitter = {
    async split(projectName, size, format) {
      calls.push({ projectName, size, format });
      return ['0001.jpg', '0002.jpg'];
    }
  };
  const useCase = new SplitProjectTiles(splitter, {
    tiling: { defaultTileSize: 512, defaultTileFormat: 'jpeg' }
  });
  const result = await useCase.execute('lote', { tileSize: '0', tileFormat: 'gif' });
  assert.equal(result.success, true);
  assert.equal(result.count, 2);
  assert.deepEqual(calls[0], { projectName: 'lote', size: 2048, format: 'png' });

  const defaults = await useCase.execute('lote', {});
  assert.equal(defaults.tileSize, 512);
  assert.equal(defaults.tileFormat, 'jpeg');
});

test('EnsureProjectPolygons no vuelve a teselar si los polígonos ya existen', async () => {
  const present = new Set(['ortho']);
  const layout = {
    fileSystem: {
      existsSync: (target) => present.has(target),
      readdirSync: () => ['0001.png', 'notas.txt']
    },
    resolveOrthophotoPath: () => 'ortho',
    join: () => 'poly'
  };
  const splitter = {
    isPolygonTileFile: (name) => name.endsWith('.png'),
    split: async () => ['0001.png']
  };
  const config = { tiling: { defaultTileSize: 512, defaultTileFormat: 'png' } };
  const useCase = new EnsureProjectPolygons(layout, splitter, config);

  present.add('poly');
  assert.deepEqual(await useCase.execute('lote'), { generated: false, reason: 'already_exists' });

  present.delete('poly');
  assert.deepEqual(await useCase.execute('lote'), { generated: true, count: 1 });

  present.delete('ortho');
  assert.deepEqual(await useCase.execute('lote'), { generated: false, reason: 'no_orthophoto' });
});

test('StartOdmProcess no arranca el proceso si la calidad no existe', async () => {
  let started = null;
  const useCase = new StartOdmProcess({
    start: (projectName, quality) => {
      started = { projectName, quality };
      return { ok: true };
    }
  });
  assert.deepEqual(await useCase.execute('lote', 'rapida'), { ok: true });
  assert.deepEqual(started, { projectName: 'lote', quality: 'rapida' });
  assert.throws(() => useCase.execute('lote', 'ultra'), /Calidad no válida/);
  assert.equal(started.quality, 'rapida');
});

test('ReplaceOrthophoto exige un GeoTIFF', async () => {
  const useCase = new ReplaceOrthophoto({
    layout: { join: () => '' },
    splitter: {},
    eventBus: { emit() {} },
    config: { tiling: {} }
  });
  await assert.rejects(() => useCase.execute('lote', null), (error) => error.status === 400);
});

test('sendDomainError distingue una regla de negocio de un fallo interno', () => {
  const response = () => ({
    statusCode: 0,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  });
  const invalid = response();
  sendDomainError(invalid, Object.assign(new Error('Calidad no válida'), { valid: ['alta', 'media', 'rapida'] }));
  assert.equal(invalid.statusCode, 400);
  assert.deepEqual(invalid.body.valid, ['alta', 'media', 'rapida']);

  const broken = response();
  sendDomainError(broken, new Error('disco lleno'));
  assert.equal(broken.statusCode, 500);
  assert.equal(broken.body.error, 'disco lleno');
});

test('el ingreso acepta admin, rechaza la clave y no filtra un fallo de base de datos', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', createAuthRouter({
    async execute(username, password) {
      if (!username || !password) throw new Error('Usuario y contraseña requeridos');
      if (username === 'admin' && password === 'admin') return { id: 1, username: 'admin' };
      if (username === 'caido') throw new Error('connect ECONNREFUSED');
      return null;
    }
  }));
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  try {
    const { port } = server.address();
    const post = (body) => fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const ok = await post({ username: 'admin', password: 'admin' });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).user.username, 'admin');

    const denied = await post({ username: 'admin', password: 'otra' });
    assert.equal(denied.status, 401);

    const missing = await post({ username: '', password: '' });
    assert.equal(missing.status, 400);

    const down = await post({ username: 'caido', password: 'admin' });
    assert.equal(down.status, 500);
    assert.equal((await down.json()).error, 'Error de base de datos');
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test('las definiciones de modelo apuntan a piedras, malezas, estrés y personalizados', () => {
  const definitions = createModelDefinitions(path.join('C:', 'repo'));
  assert.equal(definitions.stones.label, 'Piedras');
  assert.equal(definitions.weeds.color, '#2563eb');
  assert.equal(definitions.stress.color, '#f59e0b');
  assert.equal(definitions.custom.label, 'Personalizados');
  assert.equal(
    definitions.stress.tasks.detection,
    path.join('C:', 'repo', 'models', 'stress', 'runs')
  );
});

test('DatasetLayout prefiere el GeoTIFF original y nombra la nube de puntos', () => {
  const files = new Set([
    path.normalize('/data/lote/odm_orthophoto/odm_orthophoto.tif'),
    path.normalize('/data/lote/odm_georeferencing/odm_georeferenced_model.laz')
  ]);
  const layout = new DatasetLayout('/data', { existsSync: (target) => files.has(path.normalize(target)) });
  assert.equal(
    path.normalize(layout.resolveOrthophotoPath('lote')),
    path.normalize('/data/lote/odm_orthophoto/odm_orthophoto.tif')
  );
  files.add(path.normalize('/data/lote/odm_orthophoto/odm_orthophoto.original.tif'));
  assert.match(layout.resolveOrthophotoPath('lote'), /original\.tif$/);
  assert.equal(
    layout.describePointCloudSource(layout.resolvePointCloudPath('lote')).displayTitle,
    'Modelo georreferenciado'
  );
  assert.equal(layout.describePointCloudSource('/tmp/otro.ply').displayTitle, 'Nube de puntos');
});

test('removeDirRobust borra una carpeta temporal del lote', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agrovision-lote-'));
  fs.writeFileSync(path.join(dir, 'tesela.jpg'), 'jpeg');
  await removeDirRobust(dir);
  assert.equal(fs.existsSync(dir), false);
});
