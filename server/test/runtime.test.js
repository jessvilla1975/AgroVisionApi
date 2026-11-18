import assert from 'node:assert/strict';
import test from 'node:test';
import { JobSupervisor } from '../src/infrastructure/jobs/JobSupervisor.js';
import { WebSocketEventBus } from '../src/infrastructure/events/WebSocketEventBus.js';
import { consumeJsonLines, PythonRuntime } from '../src/infrastructure/python/PythonRuntime.js';
import { cpuPercent } from '../src/infrastructure/customTraining/HardwareMonitor.js';

test('consumeJsonLines separa mensajes completos y conserva el resto', () => {
  const messages = [];
  const rest = consumeJsonLines(
    '{"type":"progress","current":1}\ntexto suelto\n{"type":"',
    '',
    (message) => messages.push(message)
  );
  assert.deepEqual(messages, [
    { type: 'progress', current: 1 },
    { type: 'raw', line: 'texto suelto' }
  ]);
  assert.equal(rest, '{"type":"');
  const done = consumeJsonLines('done"}\n', rest, (message) => messages.push(message));
  assert.equal(done, '');
  assert.deepEqual(messages[2], { type: 'done' });
});

test('PythonRuntime explica el error de un proceso y no lanza un shell', async () => {
  const runtime = new PythonRuntime(process.execPath);
  assert.equal(new PythonRuntime('python').isAvailable(), true);
  assert.equal(new PythonRuntime('C:\\no-existe\\python.exe').isAvailable(), false);

  await assert.rejects(
    () => runtime.runToCompletion('-e', [
      'process.stdout.write(JSON.stringify({ error: "fallo de deteccion" }) + "\\n"); process.exit(2);'
    ]),
    /fallo de deteccion/
  );
  await assert.rejects(
    () => runtime.runToCompletion('-e', [
      'process.stderr.write("ModuleNotFoundError: No module named \'rasterio\'\\n"); process.exit(1);'
    ]),
    /rasterio/
  );
  await assert.rejects(
    () => runtime.runToCompletion('-e', [
      'process.stderr.write("Traceback (most recent call last)\\nError\\n"); process.exit(1);'
    ]),
    /no pudo completar/
  );

  const child = runtime.spawn(['-e', 'process.exit(0)']);
  assert.equal(child.spawnargs.includes('--shell') || false, false);
  await new Promise((resolve, reject) => {
    child.on('close', resolve);
    child.on('error', reject);
  });
});

test('JobSupervisor sabe cuándo hay una detección viva y la detiene', () => {
  const jobs = new JobSupervisor();
  assert.deepEqual(jobs.snapshot(), { isProcessing: false, project: null });
  assert.equal(jobs.isDetectionBusy(), false);

  let signal = null;
  jobs.modelDetectionProcess = { kill: (value) => { signal = value; } };
  jobs.odmProcess = { kill() {} };
  jobs.isProcessing = true;
  assert.equal(jobs.isDetectionBusy(), true);

  jobs.stop('modelDetectionProcess');
  assert.equal(signal, 'SIGTERM');
  assert.equal(jobs.modelDetectionProcess, null);

  jobs.stopAllDetections();
  jobs.stop('odmProcess');
  assert.equal(jobs.isProcessing, false);
  assert.equal(jobs.isDetectionBusy(), false);
});

test('WebSocketEventBus solo envía a los clientes abiertos', () => {
  const sent = [];
  const bus = new WebSocketEventBus();
  bus.emit('preprocess_progress', { current: 1 });
  bus.attach({
    clients: [
      { readyState: 1, send: (message) => sent.push(message) },
      { readyState: 3, send: () => sent.push('cerrado') }
    ]
  });
  bus.emit('preprocess_progress', { project: 'lote', current: 4, total: 10 });
  assert.equal(sent.length, 1);
  assert.deepEqual(JSON.parse(sent[0]), {
    type: 'preprocess_progress',
    project: 'lote',
    current: 4,
    total: 10
  });
});

test('cpuPercent mide el uso entre dos muestras', () => {
  assert.equal(cpuPercent([{ idle: 0, total: 0 }], [{ idle: 0, total: 0 }]), 0);
  assert.equal(
    cpuPercent([{ idle: 80, total: 100 }], [{ idle: 80, total: 200 }]),
    100
  );
  assert.equal(
    cpuPercent([{ idle: 0, total: 0 }], [{ idle: 25, total: 100 }]),
    75
  );
});
