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

export async function predictStones(token, file, conf = 0.25) {
  const form = new FormData();
  form.append('file', file);

  const res = await fetch(`${API_BASE}/pipeline/stones/predict?conf=${conf}`, {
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
