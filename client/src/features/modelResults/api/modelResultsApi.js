import { apiUrl } from '../../../shared/config/api';
import { getJson, sendJson } from '../../../shared/http/client';

export function listModelResults() {
  return getJson('/model-results');
}

export function getModelRun(run) {
  return getJson(`/model-results/${encodeURIComponent(run.category)}/${encodeURIComponent(run.taskKey)}/${encodeURIComponent(run.name)}`);
}

export function getModelReview(run) {
  return getJson(`/model-results/${encodeURIComponent(run.category)}/${encodeURIComponent(run.taskKey)}/${encodeURIComponent(run.name)}/revision`);
}

export function startModelReview(run) {
  return sendJson(`/model-results/${encodeURIComponent(run.category)}/${encodeURIComponent(run.taskKey)}/${encodeURIComponent(run.name)}/revision`, 'POST');
}

export function cancelModelReview() {
  return sendJson('/model-results/revision/cancelar', 'POST');
}

export function modelRunFileUrl(run, file) {
  const encodedFile = file.split('/').map(encodeURIComponent).join('/');
  return apiUrl(`/model-results/${encodeURIComponent(run.category)}/${encodeURIComponent(run.taskKey)}/${encodeURIComponent(run.name)}/archivos/${encodedFile}`);
}
