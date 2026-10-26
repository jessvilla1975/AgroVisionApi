import { getJson, sendJson } from '../../../shared/http/client';

export function getTrainingOptions() {
  return getJson('/entrenamiento/opciones');
}

export function getTrainingStatus() {
  return getJson('/entrenamiento/estado');
}

export function browseTrainingFolder(folder = '') {
  const query = folder ? `?path=${encodeURIComponent(folder)}` : '';
  return getJson(`/entrenamiento/explorar${query}`);
}

export function inspectTrainingDataset(folder) {
  return sendJson('/entrenamiento/inspeccionar', 'POST', { folder });
}

export function startCustomTraining(config) {
  return sendJson('/entrenamiento/entrenar', 'POST', config);
}

export function cancelCustomTraining() {
  return sendJson('/entrenamiento/entrenar/cancelar', 'POST');
}

export function dismissCustomTraining() {
  return sendJson('/entrenamiento/estado/limpiar', 'POST');
}
