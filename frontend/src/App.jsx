import { useEffect, useMemo, useState } from 'react';
import {
  fetchDetectionTargets,
  fetchNavigation,
  loginRequest,
  predictDetections,
  toAbsoluteAssetUrl,
} from './api';

const initialLogin = { username: 'admin', password: 'admin' };

const PIPELINE_ROUTES = {
  '/pipeline/piedras': 'stones',
  '/pipeline/malezas': 'weeds',
};

const FALLBACK_TARGETS = [
  {
    id: 'stones',
    label: 'Piedras',
    models: ['stones'],
    tasks: {},
    versions: {},
    available: false,
  },
  {
    id: 'weeds',
    label: 'Malezas',
    models: ['weeds'],
    tasks: {},
    versions: {},
    available: false,
  },
  {
    id: 'combined',
    label: 'Piedras + Malezas',
    models: ['stones', 'weeds'],
    tasks: {},
    versions: {},
    available: false,
  },
];

const MODEL_LABELS = { stones: 'Piedras', weeds: 'Malezas' };
const TASK_LABELS = { detection: 'Detección de objetos', segmentation: 'Segmentación' };

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('agrovision_token') || '');
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem('agrovision_user');
    return raw ? JSON.parse(raw) : null;
  });
  const [nav, setNav] = useState({ navbar: [], sidebar: [] });
  const [activeRoute, setActiveRoute] = useState('/dashboard');
  const [loginForm, setLoginForm] = useState(initialLogin);
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [conf, setConf] = useState(0.25);
  const [target, setTarget] = useState('stones');
  const [targets, setTargets] = useState(FALLBACK_TARGETS);
  const [selectedTasks, setSelectedTasks] = useState({});
  const [selectedVersions, setSelectedVersions] = useState({});
  const [predicting, setPredicting] = useState(false);
  const [prediction, setPrediction] = useState(null);
  const [predictError, setPredictError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetchNavigation(token)
      .then((data) => {
        setNav(data);
        if (!activeRoute && data.sidebar.length) setActiveRoute(data.sidebar[0].route);
      })
      .catch(() => {
        handleLogout();
      });
    fetchDetectionTargets(token)
      .then((data) => {
        setTargets(data.targets);
        const defaultTasks = {};
        const defaultVersions = {};
        data.targets.forEach((item) => {
          item.models.forEach((model) => {
            const availableTasks = item.tasks?.[model] || [];
            const task = availableTasks.includes('detection')
              ? 'detection'
              : availableTasks[0] || '';
            defaultTasks[model] = task;
            defaultVersions[model] = item.versions?.[model]?.[task]?.[0] || '';
          });
        });
        setSelectedTasks(defaultTasks);
        setSelectedVersions(defaultVersions);
      })
      .catch(() => setTargets(FALLBACK_TARGETS));
  }, [token]);

  useEffect(() => {
    const routeTarget = PIPELINE_ROUTES[activeRoute];
    if (routeTarget) setTarget(routeTarget);
  }, [activeRoute]);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const annotatedUrl = useMemo(
    () => toAbsoluteAssetUrl(prediction?.annotated_image_url),
    [prediction]
  );

  const targetLabel = targets.find((t) => t.id === target)?.label || 'Detecciones';
  const currentTarget = targets.find((t) => t.id === target);
  const isPipelineRoute = Boolean(PIPELINE_ROUTES[activeRoute]);

  async function handleLogin(e) {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError('');
    try {
      const data = await loginRequest(loginForm.username, loginForm.password);
      setToken(data.access_token);
      setUser(data.user);
      localStorage.setItem('agrovision_token', data.access_token);
      localStorage.setItem('agrovision_user', JSON.stringify(data.user));
    } catch (err) {
      setLoginError(err.message);
    } finally {
      setLoggingIn(false);
    }
  }

  function handleLogout() {
    setToken('');
    setUser(null);
    setNav({ navbar: [], sidebar: [] });
    localStorage.removeItem('agrovision_token');
    localStorage.removeItem('agrovision_user');
  }

  async function handlePredict(e) {
    e.preventDefault();
    if (!selectedFile) return;
    setPredicting(true);
    setPredictError('');
    setPrediction(null);
    try {
      const data = await predictDetections(
        token,
        selectedFile,
        target,
        conf,
        selectedTasks,
        selectedVersions
      );
      setPrediction(data);
    } catch (err) {
      setPredictError(err.message);
    } finally {
      setPredicting(false);
    }
  }

  if (!token || !user) {
    return (
      <div className="login-page">
        <form className="login-card" onSubmit={handleLogin}>
          <span className="login-brand">AgroVision</span>
          <h1>AgroVision</h1>
          <p>Detección inteligente para cultivos de caña</p>
          <label>Usuario</label>
          <input
            value={loginForm.username}
            onChange={(e) => setLoginForm((p) => ({ ...p, username: e.target.value }))}
            required
          />
          <label>Contraseña</label>
          <input
            type="password"
            value={loginForm.password}
            onChange={(e) => setLoginForm((p) => ({ ...p, password: e.target.value }))}
            required
          />
          {loginError && <div className="error">{loginError}</div>}
          <button type="submit" disabled={loggingIn}>
            {loggingIn ? 'Ingresando...' : 'Entrar'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <button
            className="icon-btn"
            aria-label="Alternar menú lateral"
            onClick={() => setSidebarOpen((v) => !v)}
          >
            ☰
          </button>
          <div className="brand">AgroVision</div>
        </div>
        <div className="user-actions">
          <button
            className="avatar-btn"
            aria-label="Abrir menú de usuario"
            onClick={() => setProfileMenuOpen((v) => !v)}
          >
            <span>{(user.full_name || user.username).slice(0, 1).toUpperCase()}</span>
          </button>
          {profileMenuOpen && (
            <div className="avatar-menu">
              <button
                onClick={() => {
                  setProfileMenuOpen(false);
                  handleLogout();
                }}
              >
                Cerrar sesión
              </button>
            </div>
          )}
        </div>
      </header>

      <div className="main-layout">
        <aside className={`sidebar ${sidebarOpen ? 'open' : 'closed'}`}>
          <div className="sidebar-header">
            <h3>Menú</h3>
            <p>{user.username}</p>
          </div>
          {nav.sidebar.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${activeRoute === item.route ? 'active' : ''}`}
              onClick={() => setActiveRoute(item.route)}
            >
              {item.label}
            </button>
          ))}
        </aside>

        <main className="content">
          {activeRoute === '/dashboard' && (
            <section className="card welcome-card">
              <h2>Dashboard</h2>
              <p>Proyecto listo para pruebas de inferencia de piedras y malezas.</p>
              <ul className="welcome-list">
                <li>Versiones disponibles descubiertas automáticamente desde models/*/runs</li>
                <li>Modos disponibles: piedras, malezas o detección combinada</li>
                <li>Backend: FastAPI</li>
                <li>Siguiente fase: módulo de plagas</li>
              </ul>
            </section>
          )}

          {isPipelineRoute && (
            <section className="card">
              <h2>Pipeline de {targetLabel}</h2>
              <form onSubmit={handlePredict} className="predict-form">
                <label>Tipo de detección</label>
                <div className="segmented">
                  {targets.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={target === item.id ? 'active' : ''}
                      disabled={!item.available}
                      title={item.available ? item.label : 'Modelo aún no entrenado'}
                      onClick={() => {
                        setTarget(item.id);
                        setPrediction(null);
                        setPredictError('');
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                {(currentTarget?.models || []).map((model) => (
                  <div className="version-field" key={model}>
                    <label htmlFor={`task-${model}`}>
                      Tarea del modelo de {MODEL_LABELS[model] || model}
                    </label>
                    <select
                      id={`task-${model}`}
                      value={selectedTasks[model] || ''}
                      onChange={(e) => {
                        const task = e.target.value;
                        setSelectedTasks((current) => ({ ...current, [model]: task }));
                        setSelectedVersions((current) => ({
                          ...current,
                          [model]: currentTarget.versions?.[model]?.[task]?.[0] || '',
                        }));
                        setPrediction(null);
                      }}
                    >
                      {(currentTarget.tasks?.[model] || []).map((task) => (
                        <option key={task} value={task}>
                          {TASK_LABELS[task] || task}
                        </option>
                      ))}
                    </select>
                    <label htmlFor={`version-${model}`}>
                      Versión del modelo de {MODEL_LABELS[model] || model}
                    </label>
                    <select
                      id={`version-${model}`}
                      value={selectedVersions[model] || ''}
                      onChange={(e) => {
                        setSelectedVersions((current) => ({
                          ...current,
                          [model]: e.target.value,
                        }));
                        setPrediction(null);
                      }}
                    >
                      {(
                        currentTarget.versions?.[model]?.[selectedTasks[model]] || []
                      ).map((version) => (
                        <option key={version} value={version}>
                          {version}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
                <label>Imagen</label>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                />
                <label>Confianza ({conf.toFixed(2)})</label>
                <input
                  type="range"
                  min="0.1"
                  max="0.9"
                  step="0.05"
                  value={conf}
                  onChange={(e) => setConf(Number(e.target.value))}
                />
                <button
                  type="submit"
                  disabled={!selectedFile || predicting || !currentTarget?.available}
                >
                  {predicting ? 'Procesando...' : `Detectar ${targetLabel.toLowerCase()}`}
                </button>
                {predictError && <div className="error">{predictError}</div>}
              </form>

              <div className="results-grid">
                <div className="result-panel">
                  <h3>Imagen original</h3>
                  {previewUrl ? <img src={previewUrl} alt="preview" /> : <p>Sin imagen cargada.</p>}
                </div>
                <div className="result-panel">
                  <h3>Resultado detectado</h3>
                  {annotatedUrl ? <img src={annotatedUrl} alt="pred" /> : <p>Aún sin predicción.</p>}
                  {prediction && (
                    <div className="stats">
                      <strong>Detecciones:</strong> {prediction.total_detections}
                      <div className="chips">
                        {Object.entries(prediction.counts_by_class || {}).map(([key, count]) => (
                          <span className="chip" key={key}>
                            {key}: {count}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {annotatedUrl && (
                    <a className="download-btn" href={annotatedUrl} download>
                      Descargar resultado
                    </a>
                  )}
                </div>
              </div>

              {prediction && (
                <div className="detections-table-wrap">
                  <h3>Detalle de detecciones</h3>
                  {prediction.detections.length === 0 ? (
                    <p>Sin detecciones para esta imagen.</p>
                  ) : (
                    <table className="detections-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Modelo</th>
                          <th>Clase</th>
                          <th>Confianza</th>
                          <th>x1</th>
                          <th>y1</th>
                          <th>x2</th>
                          <th>y2</th>
                        </tr>
                      </thead>
                      <tbody>
                        {prediction.detections.map((det, idx) => (
                          <tr key={`${det.model}-${det.cls_name}-${idx}`}>
                            <td>{idx + 1}</td>
                            <td>
                              {MODEL_LABELS[det.model] || det.model} ·{' '}
                              {TASK_LABELS[det.task] || det.task} ({det.model_version})
                            </td>
                            <td>{det.cls_name}</td>
                            <td>{(det.confidence * 100).toFixed(2)}%</td>
                            <td>{det.bbox.x1.toFixed(1)}</td>
                            <td>{det.bbox.y1.toFixed(1)}</td>
                            <td>{det.bbox.x2.toFixed(1)}</td>
                            <td>{det.bbox.y2.toFixed(1)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </section>
          )}

          {activeRoute !== '/dashboard' && !isPipelineRoute && (
            <section className="card">
              <h2>Módulo en construcción</h2>
              <p>Este menú quedará conectado en las siguientes iteraciones.</p>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
