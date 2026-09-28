import { apiUrl } from '../../../shared/config/api';
import { downloadBinary, getJson, headOk, sendJson } from '../../../shared/http/client';

function projectPath(project, suffix) {
  return `/projects/${encodeURIComponent(project)}${suffix}`;
}

export function getDetectionModels() {
  return getJson('/detection/models');
}

export function getDetectionResult(project) {
  return getJson(projectPath(project, '/detection/model'), { cache: 'no-store' });
}

export function startDetection(project, selection) {
  return sendJson(projectPath(project, '/detection/model'), 'POST', selection);
}

export function clearDetectionResults(project) {
  return sendJson(projectPath(project, '/detection/model/clear'), 'POST', {});
}

export function detectionTileUrl(project, runKey, filename) {
  if (!runKey || runKey === '__legacy__') {
    return apiUrl(projectPath(project, `/detection/model/tiles/${encodeURIComponent(filename)}`));
  }
  return apiUrl(
    projectPath(
      project,
      `/detection/model/tiles/${encodeURIComponent(runKey)}/${encodeURIComponent(filename)}`
    )
  );
}

export function detectionCombinedTileUrl(project, filename) {
  return apiUrl(
    projectPath(project, `/detection/model/tiles/combined/${encodeURIComponent(filename)}`)
  );
}

export function orthophotoPreviewUrl(project, version = '') {
  return apiUrl(projectPath(project, `/orthophoto/preview?t=${encodeURIComponent(version)}`));
}

export function orthophotoDownloadUrl(project) {
  return apiUrl(projectPath(project, '/detection/model/download-tif'));
}

export function downloadModelGeotiff(project) {
  return downloadBinary(
    projectPath(project, '/detection/model/download-tif'),
    `${project}_ortomosaico_detecciones.tif`
  );
}

export function getStonesResult(project) {
  return getJson(projectPath(project, '/detection/stones'));
}

export function startStonesDetection(project, body = { conf: 0.25 }) {
  return sendJson(projectPath(project, '/detection/stones'), 'POST', body);
}

export function stonesOverlayUrl(project, cacheKey = 0) {
  return apiUrl(projectPath(project, `/detection/stones/overlay?t=${encodeURIComponent(cacheKey)}`));
}

export function stonesTileUrl(project, filename) {
  return apiUrl(projectPath(project, `/detection/stones/tiles/${encodeURIComponent(filename)}`));
}

export function downloadStonesGeotiff(project) {
  return downloadBinary(
    projectPath(project, '/detection/stones/download-tif'),
    `${project}_piedras_detecciones.tif`
  );
}

export function getDespoblacionResult(project) {
  return getJson(projectPath(project, '/detection/despoblacion'));
}

export function startDespoblacionDetection(project, body) {
  return sendJson(projectPath(project, '/detection/despoblacion'), 'POST', body);
}

export function despoblacionOverlayUrl(project, cacheKey = 0) {
  return apiUrl(
    projectPath(project, `/detection/despoblacion/overlay?t=${encodeURIComponent(cacheKey)}`)
  );
}

export function despoblacionOutlineUrl(project, cacheKey = 0) {
  return apiUrl(
    projectPath(project, `/detection/despoblacion/outline?t=${encodeURIComponent(cacheKey)}`)
  );
}

export function despoblacionOutlineExists(project, cacheKey = 0) {
  return headOk(
    projectPath(project, `/detection/despoblacion/outline?t=${encodeURIComponent(cacheKey)}`)
  );
}
