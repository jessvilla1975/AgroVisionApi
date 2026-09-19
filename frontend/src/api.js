const API_BASE = 'http://localhost:8000';

export async function loginRequest(username, password) {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    const data = await safeJson(res);
    throw new Error(data?.detail || 'Error de autenticacion');
  }
  return res.json();
}

export async function fetchNavigation(token) {
  const res = await fetch(`${API_BASE}/ui/navigation`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('No se pudo cargar navegación');
  return res.json();
}

export async function fetchDetectionTargets(token) {
  const res = await fetch(`${API_BASE}/pipeline/targets`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('No se pudieron cargar los tipos de detección');
  return res.json();
}

export async function predictDetections(
  token,
  file,
  target = 'stones',
  conf = 0.25,
  modelTasks = {},
  modelVersions = {}
) {
  const form = new FormData();
  form.append('file', file);
  const params = new URLSearchParams({ target, conf: String(conf) });
  Object.entries(modelTasks).forEach(([model, task]) => {
    if (task) params.set(`${model}_task`, task);
  });
  Object.entries(modelVersions).forEach(([model, version]) => {
    if (version) params.set(`${model}_version`, version);
  });

  const res = await fetch(`${API_BASE}/pipeline/predict?${params}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) {
    const data = await safeJson(res);
    throw new Error(data?.detail || 'No se pudo procesar la imagen');
  }
  return res.json();
}

function safeJson(res) {
  try {
    return res.json();
  } catch {
    return null;
  }
}

export function toAbsoluteAssetUrl(path) {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${API_BASE}${path}`;
}
