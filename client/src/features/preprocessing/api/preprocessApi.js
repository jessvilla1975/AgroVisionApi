import { apiUrl } from '../../../shared/config/api';
import { getJson, sendJson } from '../../../shared/http/client';

export function listPolygons(project) {
  return getJson(`/projects/${encodeURIComponent(project)}/poligonos`);
}

export function splitPolygons(project, tileSize, tileFormat) {
  return sendJson(`/projects/${encodeURIComponent(project)}/split`, 'POST', { tileSize, tileFormat });
}

export function listPreprocessed(project) {
  return getJson(`/projects/${encodeURIComponent(project)}/preprocessed`);
}

export function getPreprocessSettings(project) {
  return getJson(`/projects/${encodeURIComponent(project)}/preprocess/settings`, { cache: 'no-store' });
}

export function startPreprocess(project, settings) {
  return sendJson(`/projects/${encodeURIComponent(project)}/preprocess`, 'POST', settings);
}

export function cancelPreprocess(project) {
  return sendJson(`/projects/${encodeURIComponent(project)}/preprocess/cancel`, 'POST');
}

export function preprocessedImageUrl(project, filename, cacheKey = 0) {
  const base = apiUrl(`/projects/${encodeURIComponent(project)}/preprocessed/${encodeURIComponent(filename)}`);
  return `${base}?t=${encodeURIComponent(cacheKey)}`;
}

export function preprocessedDownloadUrl(project, filename) {
  return apiUrl(`/projects/${encodeURIComponent(project)}/preprocessed/${encodeURIComponent(filename)}/download`);
}

export function polygonImageUrl(project, filename) {
  return apiUrl(`/projects/${encodeURIComponent(project)}/poligonos/${encodeURIComponent(filename)}`);
}
