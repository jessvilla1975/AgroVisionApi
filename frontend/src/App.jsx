import { useEffect, useMemo, useState } from 'react';
import { fetchNavigation, loginRequest, predictStones, toAbsoluteAssetUrl } from './api';

const initialLogin = { username: 'admin', password: 'admin' };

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
  const [predicting, setPredicting] = useState(false);
  const [prediction, setPrediction] = useState(null);
  const [predictError, setPredictError] = useState('');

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
  }, [token]);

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
      const data = await predictStones(token, selectedFile, conf);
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
        <div className="brand">AgroVision</div>
        <nav>
          {nav.navbar.map((item) => (
            <button key={item.id} onClick={() => setActiveRoute(item.route)}>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="user-actions">
          <span>{user.full_name}</span>
          <button onClick={handleLogout}>Salir</button>
        </div>
      </header>

      <div className="main-layout">
        <aside className="sidebar">
          {nav.sidebar.map((item) => (
            <button
              key={item.id}
              className={activeRoute === item.route ? 'active' : ''}
              onClick={() => setActiveRoute(item.route)}
            >
              {item.label}
            </button>
          ))}
        </aside>

        <main className="content">
          {activeRoute === '/dashboard' && (
            <section className="card">
              <h2>Dashboard</h2>
              <p>Proyecto listo para pruebas de inferencia de piedras.</p>
              <ul>
                <li>Modelo activo: `stones_v1 / best.pt`</li>
                <li>Backend: FastAPI</li>
                <li>Siguiente fase: módulos de malezas y plagas</li>
              </ul>
            </section>
          )}

          {activeRoute === '/pipeline/piedras' && (
            <section className="card">
              <h2>Pipeline de Piedras</h2>
              <form onSubmit={handlePredict} className="predict-form">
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
                <button type="submit" disabled={!selectedFile || predicting}>
                  {predicting ? 'Procesando...' : 'Detectar piedras'}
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
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {activeRoute !== '/dashboard' && activeRoute !== '/pipeline/piedras' && (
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
