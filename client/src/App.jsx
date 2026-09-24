import { useState, useCallback, useEffect } from 'react';
import { useWebSocket } from './hooks/useWebSocket';
import Header from './components/Header';
import Dashboard from './components/Dashboard';
import ImageLightbox from './components/ImageLightbox';
import DetectionView from './features/detection/components/DetectionView';
import PreprocessingView from './features/preprocessing/components/PreprocessingView';
import ProjectsView from './features/projects/components/ProjectsView';
import { uploadOrthophoto } from './features/projects/api/projectApi';
import './App.css';

const API = 'http://localhost:4000/api';

export default function App() {
  const [authUser, setAuthUser] = useState(null);
  const [loginForm, setLoginForm] = useState({ username: 'admin', password: 'admin' });
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [project, setProject] = useState('');
  const [uploadProgress, setUploadProgress] = useState(null);
  const [orthophotoUploadStatus, setOrthophotoUploadStatus] = useState('');
  const [lightbox, setLightbox] = useState(null);
  const [polygonsRefresh, setPolygonsRefresh] = useState(0);
  const [preprocessRefresh, setPreprocessRefresh] = useState(0);
  const [preprocessProgress, setPreprocessProgress] = useState({});
  const [preprocessStatus, setPreprocessStatus] = useState('idle');
  const [preprocessTiles, setPreprocessTiles] = useState([]);
  const [activeView, setActiveView] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [orthophotoBounds, setOrthophotoBounds] = useState(null);
  const [overlayError, setOverlayError] = useState('');

  const handleWsMessage = useCallback((data) => {
    switch (data.type) {
      case 'polygon_created':
        setPolygonsRefresh(n => n + 1);
        break;
      case 'polygons_complete':
        setPolygonsRefresh(n => n + 1);
        break;
      case 'preprocess':
        setPreprocessStatus(data.status);
        if (data.status === 'completed') setPreprocessRefresh(n => n + 1);
        break;
      case 'preprocess_progress':
        setPreprocessProgress({ current: data.current, total: data.total, filename: data.filename });
        break;
      case 'preprocess_tile_created':
        setPreprocessRefresh(n => n + 1);
        break;
      case 'preprocess_complete':
        setPreprocessRefresh(n => n + 1);
        setPreprocessProgress({});
        break;
    }
  }, []);

  const { connected } = useWebSocket(handleWsMessage);

  async function handleLogin(e) {
    e.preventDefault();
    setLoginError('');
    setIsLoggingIn(true);
    try {
      const response = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loginForm)
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'No se pudo iniciar sesión');
      }
      setAuthUser(data.user);
    } catch (error) {
      setLoginError(error.message);
    } finally {
      setIsLoggingIn(false);
    }
  }

  function handleProjectSelect(name) {
    setProject(name);
    setOrthophotoUploadStatus('');
    if (!name) {
      setOrthophotoBounds(null);
      setOverlayError('');
      return;
    }
    setPolygonsRefresh(n => n + 1);
    setPreprocessRefresh(n => n + 1);
    setPreprocessProgress({});
    setPreprocessStatus('idle');
    setPreprocessTiles([]);
    setOrthophotoBounds(null);
    setOverlayError('');
    // Prepara teselas para proyectos importados antes de este flujo.
    fetch(`${API}/projects/${name}/ensure-polygons`, { method: 'POST' })
      .then(r => r.json())
      .then(d => { if (d.generated) setPolygonsRefresh(n => n + 1); })
      .catch(() => {});
  }

  async function handleOrthophotoUpload(file) {
    if (!project || !file) return;
    setUploadProgress(0);
    setOrthophotoUploadStatus('Subiendo ortomosaico...');
    try {
      const data = await uploadOrthophoto(project, file, (percent) => {
        setUploadProgress(percent);
        if (percent === 100) {
          setOrthophotoUploadStatus('Preparando teselas y visualización...');
        }
      });
      setUploadProgress(null);
      setOrthophotoUploadStatus(
        `Ortomosaico listo (${data.width} × ${data.height}px, ${data.tiles} teselas).`
      );
      setPolygonsRefresh((value) => value + 1);
    } catch (error) {
      setUploadProgress(null);
      setOrthophotoUploadStatus(error.message);
    }
  }

  function openLightbox(src, title, downloadName) {
    setLightbox({ src, title, downloadName });
  }

  const orthophotoPreviewUrl = project
    ? `${API}/projects/${project}/orthophoto/preview?t=${polygonsRefresh}`
    : null;

  useEffect(() => {
    if (!project) return;
    fetch(`${API}/projects/${project}/orthophoto/overlay`)
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json())?.error || 'No disponible');
        return r.json();
      })
      .then((d) => {
        setOrthophotoBounds(d.bounds || null);
        setOverlayError('');
      })
      .catch((err) => {
        setOrthophotoBounds(null);
        setOverlayError(err.message || 'No se pudo cargar overlay');
      });
  }, [project, polygonsRefresh]);
  if (!authUser) {
    return (
      <div className="login-page">
        <form className="login-card" onSubmit={handleLogin}>
          <span className="login-brand">AgroVision</span>
          <h2>Iniciar sesión</h2>
          <label htmlFor="username">Usuario</label>
          <input
            id="username"
            type="text"
            value={loginForm.username}
            onChange={(e) => setLoginForm((prev) => ({ ...prev, username: e.target.value }))}
            autoComplete="username"
            required
          />
          <label htmlFor="password">Contraseña</label>
          <input
            id="password"
            type="password"
            value={loginForm.password}
            onChange={(e) => setLoginForm((prev) => ({ ...prev, password: e.target.value }))}
            autoComplete="current-password"
            required
          />
          {loginError && <div className="login-error">{loginError}</div>}
          <button type="submit" disabled={isLoggingIn}>
            {isLoggingIn ? 'Ingresando...' : 'Entrar'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="app">
      <Header connected={connected} />
      <div className="app-content">
        <aside className="nav-sidebar">
          <div className="nav-sidebar-header">
            <h3>Menú</h3>
            <p>{authUser?.username}</p>
          </div>
          <nav className="nav-menu">
            <button
              type="button"
              className={`nav-item ${activeView === 'dashboard' ? 'active' : ''}`}
              onClick={() => setActiveView('dashboard')}
            >
              Dashboard
            </button>
            <button
              type="button"
              className={`nav-item ${activeView === 'proyectos' ? 'active' : ''}`}
              onClick={() => setActiveView('proyectos')}
            >
              Proyectos
            </button>
            <button
              type="button"
              className={`nav-item ${activeView === 'preprocesamiento' ? 'active' : ''}`}
              onClick={() => setActiveView('preprocesamiento')}
            >
              Preprocesamiento
            </button>
            <button
              type="button"
              className={`nav-item ${activeView === 'deteccion_modelo' ? 'active' : ''}`}
              onClick={() => setActiveView('deteccion_modelo')}
            >
              Detección
            </button>
          </nav>
        </aside>

        <main className="main-area">
          {activeView === 'dashboard' && (
            <Dashboard
              onNavigate={setActiveView}
              onProjectSelect={handleProjectSelect}
            />
          )}

          {activeView === 'proyectos' && (
            <ProjectsView
              project={project}
              onProjectSelect={handleProjectSelect}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((value) => !value)}
              onUpload={handleOrthophotoUpload}
              uploadProgress={uploadProgress}
              uploadStatus={orthophotoUploadStatus}
              orthophotoBounds={orthophotoBounds}
              orthophotoPreviewUrl={orthophotoPreviewUrl}
              overlayError={overlayError}
            />
          )}

          {activeView === 'preprocesamiento' && (
            <PreprocessingView
              project={project}
              onProjectSelect={handleProjectSelect}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((value) => !value)}
              onImageClick={openLightbox}
              polygonsRefresh={polygonsRefresh}
              preprocessRefresh={preprocessRefresh}
              preprocessProgress={preprocessProgress}
              preprocessStatus={preprocessStatus}
              preprocessTiles={preprocessTiles}
              onTilesUpdate={setPreprocessTiles}
            />
          )}

          {activeView === 'deteccion_modelo' && (
            <DetectionView
              project={project}
              onProjectSelect={handleProjectSelect}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((value) => !value)}
              refreshTrigger={polygonsRefresh}
              onImageClick={openLightbox}
              orthophotoBounds={orthophotoBounds}
            />
          )}

        </main>
      </div>

      {lightbox && (
        <ImageLightbox
          src={lightbox.src}
          title={lightbox.title}
          downloadName={lightbox.downloadName}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}
