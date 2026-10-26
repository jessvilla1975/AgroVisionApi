import { useCallback, useEffect, useState } from 'react';
import {
  ensurePolygons,
  getOrthophotoOverlay,
  orthophotoPreviewUrl,
  uploadOrthophoto
} from '../features/projects/api/projectApi';
import { useWebSocket } from '../shared/realtime/useWebSocket';

export function useWorkspaceSession() {
  const [project, setProject] = useState('');
  const [uploadProgress, setUploadProgress] = useState(null);
  const [orthophotoUploadStatus, setOrthophotoUploadStatus] = useState('');
  const [lightbox, setLightbox] = useState(null);
  const [polygonsRefresh, setPolygonsRefresh] = useState(0);
  const [preprocessRefresh, setPreprocessRefresh] = useState(0);
  const [preprocessProgress, setPreprocessProgress] = useState({});
  const [preprocessStatus, setPreprocessStatus] = useState('idle');
  const [preprocessMessage, setPreprocessMessage] = useState('');
  const [preprocessTiles, setPreprocessTiles] = useState([]);
  const [preprocessCacheKey, setPreprocessCacheKey] = useState(0);
  const [activeView, setActiveView] = useState('dashboard');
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

  function handleProjectSelect(name) {
    setProject(name);
    setOrthophotoUploadStatus('');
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
    setOrthophotoUploadStatus('Subiendo ortomosaico...');
    try {
      const data = await uploadOrthophoto(project, file, (percent) => {
        setUploadProgress(percent);
        if (percent === 100) setOrthophotoUploadStatus('Preparando teselas y visualización...');
      });
      setUploadProgress(null);
      setOrthophotoUploadStatus(
        `Ortomosaico listo (${data.width} × ${data.height}px, ${data.tiles} teselas).`
      );
      setPolygonsRefresh((value) => value + 1);
    } catch (err) {
      setUploadProgress(null);
      setOrthophotoUploadStatus(err.message);
    }
  }

  useEffect(() => {
    if (!project) return;
    getOrthophotoOverlay(project)
      .then((data) => {
        setOrthophotoBounds(data.bounds || null);
        setOverlayError('');
      })
      .catch((err) => {
        setOrthophotoBounds(null);
        setOverlayError(
          /georreferenc|GeoTIFF|dependencias/i.test(err.message)
            ? err.message
            : ''
        );
      });
  }, [project, polygonsRefresh]);

  return {
    connected,
    project,
    uploadProgress,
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
    orthophotoPreviewUrl: project ? orthophotoPreviewUrl(project, polygonsRefresh) : null,
    resetPreprocess() {
      setPreprocessStatus('idle');
      setPreprocessMessage('');
      setPreprocessProgress({});
      setPreprocessTiles([]);
      setLightbox(null);
    }
  };
}
