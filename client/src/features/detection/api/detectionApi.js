import { apiUrl } from '../../../shared/config/api';

async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Error ${response.status}`);
  return data;
}

export async function getDetectionModels() {
  return readJson(await fetch(apiUrl('/detection/models')));
}

export async function getDetectionResult(project) {
  return readJson(await fetch(
    apiUrl(`/projects/${encodeURIComponent(project)}/detection/model`),
    { cache: 'no-store' }
  ));
}

export async function startDetection(project, selection) {
  return readJson(await fetch(
    apiUrl(`/projects/${encodeURIComponent(project)}/detection/model`),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(selection)
    }
  ));
}

export function detectionTileUrl(project, runKey, filename) {
  if (!runKey || runKey === '__legacy__') {
    return apiUrl(
      `/projects/${encodeURIComponent(project)}/detection/model/tiles/${encodeURIComponent(filename)}`
    );
  }
  return apiUrl(
    `/projects/${encodeURIComponent(project)}/detection/model/tiles/` +
    `${encodeURIComponent(runKey)}/${encodeURIComponent(filename)}`
  );
}

export function detectionCombinedTileUrl(project, filename) {
  return apiUrl(
    `/projects/${encodeURIComponent(project)}/detection/model/tiles/combined/` +
    `${encodeURIComponent(filename)}`
  );
}

export function orthophotoPreviewUrl(project, version = '') {
  return apiUrl(
    `/projects/${encodeURIComponent(project)}/orthophoto/preview?t=${encodeURIComponent(version)}`
  );
}

export function orthophotoDownloadUrl(project) {
  return apiUrl(
    `/projects/${encodeURIComponent(project)}/detection/model/download-tif`
  );
}
