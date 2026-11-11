import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ensurePolygons,
  getOrthophotoOverlay,
  orthophotoPreviewUrl,
  uploadOrthophoto
} from '../features/projects/api/projectApi';
import { useWebSocket } from '../shared/realtime/useWebSocket';

const VIEW_KEY = 'agrovision.view';
const PROJECT_KEY = 'agrovision.project';
const VIEWS = new Set([
  'dashboard',
  'proyectos',
  'preprocesamiento',
  'deteccion_modelo',
  'entrenar_modelo',
  'resultados_modelos',
  'evolucion_modelos'
]);

function readStoredView() {
  try {
    const value = localStorage.getItem(VIEW_KEY);
    return VIEWS.has(value) ? value : 'dashboard';
  } catch {
    return 'dashboard';
  }
}

function readStoredProject() {
  try {
    return localStorage.getItem(PROJECT_KEY) || '';
  } catch {
    return '';
  }
}

function remember(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // El navegador puede bloquear el almacenamiento.
  }
}

export function useWorkspaceSession() {
  const [project, setProject] = useState(readStoredProject);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [placingOrthophoto, setPlacingOrthophoto] = useState(false);
  const [orthoPreviewKey, setOrthoPreviewKey] = useState(0);
  const uploadingOrthophotoRef = useRef(false);
  const overlayRequestRef = useRef(0);
  const [orthophotoUploadStatus, setOrthophotoUploadStatus] = useState('');
  const [lightbox, setLightbox] = useState(null);
  const [polygonsRefresh, setPolygonsRefresh] = useState(0);
  const [preprocessRefresh, setPreprocessRefresh] = useState(0);
  const [preprocessProgress, setPreprocessProgress] = useState({});
  const [preprocessStatus, setPreprocessStatus] = useState('idle');
  const [preprocessMessage, setPreprocessMessage] = useState('');
  const [preprocessTiles, setPreprocessTiles] = useState([]);
  const [preprocessCacheKey, setPreprocessCacheKey] = useState(0);
  const [activeView, setActiveViewState] = useState(readStoredView);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [orthophotoBounds, setOrthophotoBounds] = useState(null);
  const [overlayError, setOverlayError] = useState('');
  const [customTrainingEvent, setCustomTrainingEvent] = useState(null);

  const handleWsMessage = useCallback((data) => {
    switch (data.type) {
      case 'custom_training':
        setCustomTrainingEvent(data);
        break;
      case 'polygon_created':
      case 'polygons_complete':
        setPolygonsRefresh((n) => n + 1);
        break;
      case 'preprocess':
        setPreprocessStatus(data.status);
        setPreprocessMessage(data.message || '');
        if (data.status === 'starting') {
          setPreprocessCacheKey((value) => value + 1);
          setPreprocessTiles([]);
          setLightbox(null);
        }
        if (data.status === 'completed') setPreprocessRefresh((n) => n + 1);
        break;
      case 'preprocess_progress':
        setPreprocessProgress({
          current: data.current,
          total: data.total,
          filename: data.filename,
          sizeMB: data.sizeMB,
          phase: data.phase
        });
        break;
      case 'preprocess_tile_created':
      case 'preprocess_complete':
        setPreprocessRefresh((n) => n + 1);
        if (data.type === 'preprocess_complete') setPreprocessProgress({});
        break;
      default:
        break;
    }
  }, []);

  const { connected } = useWebSocket(handleWsMessage);

  const setActiveView = useCallback((next) => {
    setActiveViewState((current) => {
      const value = typeof next === 'function' ? next(current) : next;
      if (!VIEWS.has(value)) return current;
      remember(VIEW_KEY, value);
      return value;
    });
  }, []);

  useEffect(() => {
    const stored = readStoredProject();
    if (!stored) return undefined;
    ensurePolygons(stored)
      .then((data) => { if (data.generated) setPolygonsRefresh((n) => n + 1); })
      .catch(() => {});
    return undefined;
  }, []);

  function handleProjectSelect(name) {
    const next = name || '';
    setProject(next);
    remember(PROJECT_KEY, next);
    setOrthophotoUploadStatus('');
    setPlacingOrthophoto(false);
    if (!name) {
      setOrthophotoBounds(null);
      setOverlayError('');
      return;
    }
    setPolygonsRefresh((n) => n + 1);
    setPreprocessRefresh((n) => n + 1);
    setPreprocessProgress({});
    setPreprocessStatus('idle');
    setPreprocessMessage('');
    setPreprocessTiles([]);
    setOrthophotoBounds(null);
    setOverlayError('');
    ensurePolygons(name)
      .then((data) => { if (data.generated) setPolygonsRefresh((n) => n + 1); })
      .catch(() => {});
  }

  async function handleOrthophotoUpload(file) {
    if (!project || !file) return;
    setUploadProgress(0);
    setPlacingOrthophoto(true);
    uploadingOrthophotoRef.current = true;
    setOrthophotoUploadStatus('Subiendo ortomosaico...');
    try {
      const data = await uploadOrthophoto(project, file, (percent) => {
        setUploadProgress(percent);
        if (percent === 100) setOrthophotoUploadStatus('Preparando teselas y colocando el mapa...');
      });
      setUploadProgress(null);
      setOrthophotoUploadStatus(
        `Ortomosaico listo (${data.width} × ${data.height}px, ${data.tiles} teselas).`
      );
      setPolygonsRefresh((value) => value + 1);
      setOrthoPreviewKey((value) => value + 1);
    } catch (err) {
      setUploadProgress(null);
      setPlacingOrthophoto(false);
      setOrthophotoUploadStatus(err.message);
    } finally {
      uploadingOrthophotoRef.current = false;
    }
  }

  const finishOrthophotoPlacement = useCallback(() => {
    setPlacingOrthophoto(false);
  }, []);

  useEffect(() => {
    if (!project) return undefined;
    const requestId = ++overlayRequestRef.current;
    getOrthophotoOverlay(project)
      .then((data) => {
        if (requestId !== overlayRequestRef.current) return;
        setOrthophotoBounds(data.bounds || null);
        setOverlayError('');
        if (!data.bounds && !uploadingOrthophotoRef.current) setPlacingOrthophoto(false);
      })
      .catch((err) => {
        if (requestId !== overlayRequestRef.current) return;
        setPlacingOrthophoto(false);
        setOrthophotoBounds(null);
        setOverlayError(
          /georreferenc|GeoTIFF|dependencias/i.test(err.message)
            ? err.message
            : ''
        );
      });
  }, [project, orthoPreviewKey]);

  return {
    connected,
    project,
    uploadProgress,
    placingOrthophoto,
    finishOrthophotoPlacement,
    orthophotoUploadStatus,
    lightbox,
    setLightbox,
    polygonsRefresh,
    preprocessRefresh,
    preprocessProgress,
    preprocessStatus,
    preprocessMessage,
    preprocessTiles,
    setPreprocessTiles,
    preprocessCacheKey,
    activeView,
    setActiveView,
    sidebarOpen,
    setSidebarOpen,
    orthophotoBounds,
    overlayError,
    customTrainingEvent,
    handleProjectSelect,
    handleOrthophotoUpload,
    orthophotoPreviewUrl: project ? orthophotoPreviewUrl(project, orthoPreviewKey) : null,
    resetPreprocess() {
      setPreprocessStatus('idle');
      setPreprocessMessage('');
      setPreprocessProgress({});
      setPreprocessTiles([]);
      setLightbox(null);
    }
  };
}
