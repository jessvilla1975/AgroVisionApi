import { apiUrl } from '../../../shared/config/api';
import { getJson, readJson, sendJson } from '../../../shared/http/client';

export function listProjects() {
  return getJson('/projects').catch(() => []);
}

export function createProject(name) {
  return sendJson('/projects', 'POST', { name });
}

export function renameProject(currentName, name) {
  return sendJson(`/projects/${encodeURIComponent(currentName)}`, 'PATCH', { name });
}

export function deleteProject(name) {
  return sendJson(`/projects/${encodeURIComponent(name)}`, 'DELETE');
}

export function ensurePolygons(project) {
  return sendJson(`/projects/${encodeURIComponent(project)}/ensure-polygons`, 'POST');
}

export async function getOrthophotoOverlay(project) {
  const response = await fetch(
    apiUrl(`/projects/${encodeURIComponent(project)}/orthophoto/overlay`)
  );
  if (response.status === 404) return { bounds: null };
  return readJson(response);
}

export function orthophotoPreviewUrl(project, cacheKey = 0) {
  return apiUrl(`/projects/${encodeURIComponent(project)}/orthophoto/preview?t=${cacheKey}`);
}

export function projectDownloadUrl(project, endpoint) {
  return apiUrl(`/projects/${encodeURIComponent(project)}/${endpoint}`);
}

export function statsImageUrl(project, filename) {
  return apiUrl(`/projects/${encodeURIComponent(project)}/stats/${encodeURIComponent(filename)}`);
}

export function uploadOrthophoto(project, file, onProgress) {
  const formData = new FormData();
  formData.append('orthophoto', file);

  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', apiUrl(`/projects/${encodeURIComponent(project)}/orthophoto`));
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress?.(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      let data = {};
      try { data = JSON.parse(request.responseText); } catch { /* response may be empty */ }
      if (request.status >= 200 && request.status < 300) resolve(data);
      else reject(new Error(data.error || 'No se pudo procesar el ortomosaico'));
    };
    request.onerror = () => reject(new Error('No se pudo conectar con el servidor'));
    request.send(formData);
  });
}
