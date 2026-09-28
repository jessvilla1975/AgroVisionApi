import { apiUrl } from '../config/api';

export async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Error ${response.status}`);
  return data;
}

export function getJson(path, options = {}) {
  return fetch(apiUrl(path), options).then(readJson);
}

export function sendJson(path, method, body) {
  const headers = {};
  const payload = body === undefined ? undefined : JSON.stringify(body);
  if (payload !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(apiUrl(path), {
    method,
    headers,
    body: payload
  }).then(readJson);
}

export async function headOk(path) {
  try {
    const response = await fetch(apiUrl(path), { method: 'HEAD' });
    return response.ok;
  } catch {
    return false;
  }
}

export async function fetchBinary(path) {
  const response = await fetch(apiUrl(path));
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || `Error ${response.status}`);
  }
  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const filename = disposition.match(/filename="?([^"]+)"?/i)?.[1] || null;
  return { blob, filename };
}

export function saveBlob(blob, filename) {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(blobUrl);
}

export async function downloadBinary(path, fallbackName) {
  const { blob, filename } = await fetchBinary(path);
  saveBlob(blob, filename || fallbackName);
}
