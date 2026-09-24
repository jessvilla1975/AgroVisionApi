import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthenticateUser } from '../src/application/auth/AuthenticateUser.js';
import { DetectionModelSelection } from '../src/domain/detection/DetectionModelSelection.js';
import { ProjectName } from '../src/domain/project/ProjectName.js';

test('DetectionModelSelection acepta una selección válida', () => {
  const selection = new DetectionModelSelection({
    model: 'weeds',
    task: 'segmentation',
    version: 'weeds_seg_v1'
  });
  assert.equal(selection.model, 'weeds');
  assert.equal(selection.task, 'segmentation');
});

test('DetectionModelSelection rechaza rutas y tareas desconocidas', () => {
  assert.throws(
    () => new DetectionModelSelection({
      model: '../weeds',
      task: 'segmentation',
      version: 'v1'
    }),
    /no es válida/
  );
  assert.throws(
    () => new DetectionModelSelection({
      model: 'weeds',
      task: 'clasificacion',
      version: 'v1'
    }),
    /Tarea no soportada/
  );
});

test('ProjectName normaliza nombres y bloquea traversal', () => {
  assert.equal(new ProjectName('  Lote Norte  ').toString(), 'Lote Norte');
  assert.throws(() => new ProjectName('../secreto'), /caracteres no permitidos/);
  assert.throws(() => new ProjectName(''), /requerido/);
});

test('AuthenticateUser depende del puerto de usuarios y valida credenciales', async () => {
  const repository = {
    async findByCredentials(credentials) {
      return credentials.username === 'admin' && credentials.password === 'admin'
        ? { id: 1, username: 'admin' }
        : null;
    }
  };
  const useCase = new AuthenticateUser(repository);

  assert.deepEqual(await useCase.execute('admin', 'admin'), { id: 1, username: 'admin' });
  assert.equal(await useCase.execute('admin', 'incorrecta'), null);
  await assert.rejects(() => useCase.execute('', ''), /requeridos/);
});
