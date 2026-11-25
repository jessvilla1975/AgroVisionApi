import { useEffect, useMemo, useState } from 'react';
import OrthophotoPlane from '../../../shared/ui/OrthophotoPlane';
import StyledSelect from '../../../shared/ui/StyledSelect';
import { getJson } from '../../../shared/http/client';
import { getPreprocessSettings } from '../../preprocessing/api/preprocessApi';
import { listModelResults } from '../../modelResults/api/modelResultsApi';
import {
  clearDetectionResults,
  detectionCombinedTileUrl,
  detectionTileUrl,
  downloadModelGeotiff,
  getDetectionModels,
  getDetectionResult,
  orthophotoPreviewUrl,
  startDetection
} from '../api/detectionApi';
import { useDetectionEvents } from '../hooks/useDetectionEvents';
import {
  downloadDetectionReport,
  summarizeDetectionReport
} from '../report/detectionReport';
import {
  buildClassLegend,
  detectionsToMapOverlays
} from '../utils/detectionGeo';
import './StonesDetectionPanel.css';

const EMPTY_RESULT = { total_tiles: 0, total_detections: 0, detections: [], runs: [] };
const TASK_LABELS = {
  detection: 'Detección de objetos',
  segmentation: 'Segmentación'
};

function rankedVersions(runs, modelId, taskId, catalog) {
  const allowed = new Set(catalog);
  const ranked = (runs || [])
    .filter((run) => (
      run.category === modelId
      && (run.task === taskId || run.taskKey === taskId)
      && allowed.has(run.name)
      && typeof run.best?.mAP50 === 'number'
    ))
    .sort((a, b) => b.best.mAP50 - a.best.mAP50 || a.name.localeCompare(b.name))
    .slice(0, 3)
    .map((run) => ({ name: run.name, score: run.best.mAP50 }));
  if (ranked.length) return ranked;
  return [];
}

export default function ModelDetectionPanel({
  project,
  refreshTrigger,
  onImageClick,
  orthophotoBounds
}) {
  const [models, setModels] = useState([]);
  const [metricRuns, setMetricRuns] = useState([]);
  const [modelId, setModelId] = useState('');
  const [task, setTask] = useState('');
  const [version, setVersion] = useState('');
  const [conf, setConf] = useState(0.45);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [status, setStatus] = useState('');
  const [result, setResult] = useState(EMPTY_RESULT);
  const [downloadState, setDownloadState] = useState({
    status: 'idle',
    error: ''
  });
  const [reportState, setReportState] = useState('idle');
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const selectedModel = models.find((item) => item.id === modelId);
  const tasks = selectedModel?.tasks || {};
  const versions = tasks[task] || [];
  const ranked = useMemo(
    () => rankedVersions(metricRuns, modelId, task, versions),
    [metricRuns, modelId, task, versions]
  );

  function loadResult() {
    if (!project) return;
    getDetectionResult(project)
      .then((data) => setResult(data || EMPTY_RESULT))
      .catch(() => setResult(EMPTY_RESULT));
  }

  useEffect(() => {
    getDetectionModels()
      .then(({ models: availableModels = [] }) => {
        setModels(availableModels);
        const firstModel = availableModels.find((item) => item.id === 'stones' && item.available)
          || availableModels.find((item) => item.available);
        if (!firstModel) return;
        const firstTask = Object.keys(firstModel.tasks)
          .find((taskId) => firstModel.tasks[taskId]?.length);
        setModelId(firstModel.id);
        setTask(firstTask || '');
      })
      .catch(() => setStatus('No se pudo cargar el catálogo de modelos.'));
    listModelResults()
      .then((data) => setMetricRuns(data.runs || []))
      .catch(() => setMetricRuns([]));
  }, []);

  useEffect(() => {
    if (!ranked.length) return;
    if (!ranked.some((item) => item.name === version)) setVersion(ranked[0].name);
  }, [ranked, version]);

  useEffect(() => {
    loadResult();
  }, [project, refreshTrigger]);

  useEffect(() => {
    if (!confirmClear) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape' && !clearing) setConfirmClear(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmClear, clearing]);

  useDetectionEvents(project, {
    onProgress: (message) => {
      setProgress({ current: message.current || 0, total: message.total || 0 });
      setStatus(
        `Analizando ${message.current}/${message.total}: ${message.filename || ''} ` +
        `(${message.detections || 0} detecciones)`
      );
    },
    onStatus: (message) => {
      if (message.status === 'starting') {
        setRunning(true);
        setStatus(message.message || 'Iniciando detección...');
      }
      if (message.status === 'error') {
        setRunning(false);
        setStatus(`Error: ${message.message || 'falló la detección'}`);
      }
      if (message.status === 'completed') {
        setRunning(false);
        setStatus(message.message || 'Detección completada.');
        loadResult();
      }
    }
  });

  const normalizedDetections = useMemo(() => {
    const runLabels = new Map((result.runs || []).map((run) => [
      run.run_key,
      run.model_label || run.selected_model_label || run.selected_model
    ]));
    return (result.detections || []).map((detection) => ({
      ...detection,
      run_key: detection.run_key || '__legacy__',
      model_label: detection.model_label
        || runLabels.get(detection.run_key)
        || result.selected_model_label
        || result.selected_model
        || detection.class_name
        || 'Modelo'
    }));
  }, [result]);

  const detectionsByTile = useMemo(() => {
    const grouped = new Map();
    for (const detection of normalizedDetections) {
      const key = detection.tile;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(detection);
    }
    return [...grouped.values()].map((detections) => ({
      tile: detections[0].tile,
      modelLabel: [...new Set(detections.map((item) =>
        item.model_label || item.class_name || 'Modelo'))].join(' + '),
      color: detections[0].color || '#e6194b',
      count: detections.length,
      versions: [...new Set(detections.map((detection) =>
        (result.runs || []).find((run) =>
          run.run_key === detection.run_key)?.selected_version
          || result.selected_version
          || '').filter(Boolean))].join(' + ')
    }));
  }, [normalizedDetections, result.runs, result.selected_version]);

  const mapOverlays = useMemo(() => {
    return detectionsToMapOverlays(
      normalizedDetections,
      orthophotoBounds,
      result.source_width,
      result.source_height
    );
  }, [normalizedDetections, orthophotoBounds, result.source_height, result.source_width]);

  const stats = useMemo(() => {
    const detections = normalizedDetections;
    if (!detections.length) return null;
    const models = new Set(detections.map((item) =>
      item.model_label || item.class_name)).size;
    return { models };
  }, [normalizedDetections]);

  const classLegend = useMemo(
    () => buildClassLegend(normalizedDetections),
    [normalizedDetections]
  );

  function selectModel(nextModelId) {
    const nextModel = models.find((item) => item.id === nextModelId);
    const nextTask = Object.keys(nextModel?.tasks || {})
      .find((taskId) => nextModel.tasks[taskId]?.length) || '';
    setModelId(nextModelId);
    setTask(nextTask);
    setVersion('');
  }

  function selectTask(nextTask) {
    setTask(nextTask);
    setVersion('');
  }

  async function runDetection() {
    if (!project || !modelId || !task || !version) return;
    setRunning(true);
    setProgress({ current: 0, total: 0 });
    setStatus('Preparando el ortomosaico para detección...');
    try {
      const confidence = Math.min(0.99, Math.max(0.01, Number(conf) || 0.45));
      await startDetection(project, { model: modelId, task, version, conf: confidence });
    } catch (error) {
      setRunning(false);
      setStatus(`Error: ${error.message}`);
    }
  }

  async function confirmClearDetections() {
    if (!project || running || clearing) return;
    setClearing(true);
    try {
      await clearDetectionResults(project);
      setResult(EMPTY_RESULT);
      setProgress({ current: 0, total: 0 });
      setDownloadState({ status: 'idle', error: '' });
      setStatus('Resultados eliminados. El catálogo de modelos sigue disponible para una nueva ejecución.');
      setConfirmClear(false);
    } catch (error) {
      setStatus(`No se pudieron eliminar las detecciones: ${error.message}`);
      setConfirmClear(false);
    } finally {
      setClearing(false);
    }
  }

  async function printReport() {
    if (!project || reportState === 'working') return;
    setReportState('working');
    setStatus('');
    try {
      let settings = null;
      try {
        settings = await getPreprocessSettings(project);
      } catch {
        settings = null;
      }
      const summary = summarizeDetectionReport(result);
      summary.runs = summary.runs.map((run) => ({
        ...run,
        tileUrl: run.topTile ? detectionTileUrl(project, run.runKey, run.topTile.tile) : ''
      }));
      let grid = null;
      try {
        grid = await getJson(`/projects/${encodeURIComponent(project)}/poligonos/manifest.json`);
      } catch {
        grid = null;
      }
      await downloadDetectionReport({
        project,
        previewUrl,
        settings,
        summary,
        bounds: orthophotoBounds,
        tileSize: Number(grid?.tileSize) || 0,
        sourceWidth: Number(grid?.sourceWidth || result.source_width) || 0,
        sourceHeight: Number(grid?.sourceHeight || result.source_height) || 0
      });
    } catch (error) {
      setStatus(error.message || 'No se pudo generar el informe.');
    } finally {
      setReportState('idle');
    }
  }

  async function downloadAnnotatedGeotiff() {
    if (!project || downloadState.status === 'processing') return;
    setDownloadState({ status: 'processing', error: '' });
    try {
      await downloadModelGeotiff(project);
      setDownloadState({ status: 'idle', error: '' });
    } catch (error) {
      setDownloadState({
        status: 'error',
        error: error.message || 'No se pudo generar el GeoTIFF etiquetado.'
      });
    }
  }

  const percent = progress.total
    ? Math.round((progress.current / progress.total) * 100)
    : 0;
  const previewUrl = project ? orthophotoPreviewUrl(project, refreshTrigger) : '';

  return (
    <div className="stones-detection-panel">
      <div className="stones-toolbar">
        <div className="stones-toolbar-heading">
          <div>
            <strong>Configurar detección</strong>
            <span>Los desplegables son el catálogo. Limpiar borra teselas, overlays y detecciones ya ejecutadas.</span>
          </div>
          {!!result.runs?.length && (
            <span className="stones-saved-runs">{result.runs.length} modelos guardados</span>
          )}
        </div>
        <div className="stones-toolbar-row">
          <label className="despob-param">
            <span>Modelo</span>
            <StyledSelect
              ariaLabel="Modelo"
              value={modelId}
              disabled={running}
              onChange={selectModel}
              options={models.map((model) => ({
                value: model.id,
                label: `${model.label}${model.available ? '' : ' (sin pesos)'}`,
                disabled: !model.available
              }))}
            />
          </label>
          <label className="despob-param">
            <span>Tarea</span>
            <StyledSelect
              ariaLabel="Tarea"
              value={task}
              disabled={running}
              onChange={selectTask}
              options={Object.entries(tasks)
                .filter(([, taskVersions]) => taskVersions.length)
                .map(([taskId]) => ({
                  value: taskId,
                  label: TASK_LABELS[taskId] || taskId
                }))}
            />
          </label>
          <label className="despob-param">
            <span>Versión entrenada</span>
            <StyledSelect
              ariaLabel="Versión entrenada"
              value={version}
              disabled={running}
              onChange={setVersion}
              options={ranked.map((item, index) => ({
                value: item.name,
                label: index === 0 ? `${item.name} · mejor` : item.name,
                className: index === 0 ? 'best' : ''
              }))}
            />
          </label>
          <label className="despob-param">
            <span>Confianza</span>
            <input
              aria-label="Umbral de confianza"
              type="number"
              min="0.01"
              max="0.99"
              step="0.05"
              value={conf}
              disabled={running}
              onChange={(event) => setConf(event.target.value)}
            />
          </label>
          <button
            className="stones-run-btn"
            onClick={runDetection}
            disabled={running || !version || !orthophotoBounds}
          >
            <span className="stones-run-icon" aria-hidden="true">
              {running ? '···' : '▶'}
            </span>
            <span>{running ? 'Procesando detección...' : 'Ejecutar detección'}</span>
          </button>
          <button
            type="button"
            className="stones-clear-btn"
            onClick={() => setConfirmClear(true)}
            disabled={running || clearing || !project}
          >
            Limpiar detecciones
          </button>
        </div>

        {running && (
          <div className="stones-progress-wrap">
            <div className="stones-progress-header">
              <span className="stones-phase-label">Detección con modelo entrenado</span>
              <span className="stones-phase-pct">{percent}%</span>
            </div>
            <div className="stones-progress-bar">
              <div className="stones-progress-fill detection" style={{ width: `${percent}%` }} />
            </div>
          </div>
        )}
        {status && <div className="stones-status-msg">{status}</div>}
      </div>

      <div className="stones-two-col">
        <div className="stones-col stones-col-tiles">
          <div className="stones-col-header">
            <span className="stones-col-badge stones-col-badge--tiles">Resultados</span>
            <h4>Detecciones acumuladas por tesela</h4>
            <span className="stones-col-count">{result.total_detections || 0} detecciones</span>
          </div>
          {!detectionsByTile.length ? (
            <div className="stones-empty">Selecciona un modelo y ejecuta la detección.</div>
          ) : (
            <div className="stones-tiles-grid">
              {detectionsByTile.slice(0, 120).map((item) => {
                const source = detectionCombinedTileUrl(project, item.tile);
                return (
                  <button
                    key={item.tile}
                    className="stones-tile-card"
                    onClick={() => onImageClick?.(
                      source,
                      `${item.modelLabel} · ${item.tile} (${item.count})`,
                      `Detecciones_${item.tile}`.replace(/[^a-zA-Z0-9._-]+/g, '_')
                    )}
                  >
                    <div className="stones-tile-thumb">
                      <img src={source} alt={item.tile} loading="lazy" />
                      <span className="stones-tile-overlay">Ampliar</span>
                      <span
                        className="stones-tile-model"
                        style={{ '--model-color': item.color }}
                      >
                        {item.modelLabel}
                      </span>
                    </div>
                    <div className="stones-tile-meta">
                      <span className="stones-tile-name" title={item.versions || item.tile}>
                        {item.versions || item.tile}
                      </span>
                      <span className="stones-tile-count">{item.count}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="stones-col stones-col-map">
          <div className="stones-col-header">
            <span className="stones-col-badge stones-col-badge--map">Mapbox</span>
            <h4>Ortomosaico georreferenciado</h4>
            <button
              type="button"
              className="stones-download-tif-btn"
              onClick={downloadAnnotatedGeotiff}
              disabled={downloadState.status === 'processing' || !result.total_detections}
            >
              {downloadState.status === 'processing'
                ? 'Generando GeoTIFF...'
                : 'Descargar GeoTIFF etiquetado'}
            </button>
            <button
              type="button"
              className="stones-print-btn"
              onClick={printReport}
              disabled={!project || reportState === 'working'}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 9V3h12v6" />
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                <rect x="6" y="14" width="12" height="7" />
              </svg>
              {reportState === 'working' ? 'Generando informe...' : 'Descargar informe'}
            </button>
          </div>
          {classLegend.length > 0 && (
            <div className="detection-class-legend">
              {classLegend.map((item) => (
                <span key={item.name}>
                  <i style={{ backgroundColor: item.color }} />
                  {item.name}
                </span>
              ))}
            </div>
          )}
          <div className="stones-map-wrap">
            {orthophotoBounds ? (
              <OrthophotoPlane
                imageUrl={previewUrl}
                bounds={orthophotoBounds}
                detectionBoxes={mapOverlays.boxes}
                detectionPolygons={mapOverlays.polygons}
              />
            ) : (
              <div className="stones-empty stones-empty--map">
                Sube un ortomosaico GeoTIFF en Proyectos.
              </div>
            )}
          </div>
        </div>
      </div>

      {stats && (
        <div className="stones-stats-bar">
          <div className="stones-stat-item">
            <span className="stones-stat-value stones-stat-value--total">{result.total_detections}</span>
            <span className="stones-stat-label">Detecciones</span>
          </div>
          <div className="stones-stat-divider" />
          <div className="stones-stat-item">
            <span className="stones-stat-value">{stats.models}</span>
            <span className="stones-stat-label">Modelos visibles</span>
          </div>
          <div className="stones-stat-divider" />
          <div className="stones-stat-item">
            <span className="stones-stat-value">{result.runs?.length || 1}</span>
            <span className="stones-stat-label">Ejecuciones guardadas</span>
          </div>
        </div>
      )}

      {confirmClear && (
        <div
          className="geotiff-modal-backdrop"
          role="presentation"
          onClick={() => !clearing && setConfirmClear(false)}
        >
          <div
            className="geotiff-modal geotiff-modal--confirm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="clear-detections-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="geotiff-error-icon" aria-hidden="true">!</div>
            <h3 id="clear-detections-title">Limpiar resultados</h3>
            <p>
              Se eliminarán las detecciones, teselas y overlays de este proyecto.
              Los modelos entrenados seguirán disponibles para volver a ejecutarlos.
            </p>
            <div className="geotiff-modal-actions">
              <button
                type="button"
                className="geotiff-modal-close"
                onClick={() => setConfirmClear(false)}
                disabled={clearing}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="geotiff-modal-confirm"
                onClick={confirmClearDetections}
                disabled={clearing}
              >
                {clearing ? 'Eliminando...' : 'Eliminar resultados'}
              </button>
            </div>
          </div>
        </div>
      )}

      {downloadState.status !== 'idle' && (
        <div className="geotiff-modal-backdrop" role="presentation">
          <div
            className="geotiff-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="geotiff-modal-title"
          >
            {downloadState.status === 'processing' ? (
              <>
                <div className="geotiff-spinner" aria-hidden="true" />
                <h3 id="geotiff-modal-title">Preparando GeoTIFF etiquetado</h3>
                <p>
                  Estamos dibujando las detecciones y conservando la georreferenciación.
                  La descarga iniciará automáticamente.
                </p>
                <div className="geotiff-indeterminate" aria-hidden="true">
                  <span />
                </div>
                <small>No cierres ni recargues esta página.</small>
              </>
            ) : (
              <>
                <div className="geotiff-error-icon" aria-hidden="true">!</div>
                <h3 id="geotiff-modal-title">No se pudo generar el archivo</h3>
                <p>{downloadState.error}</p>
                <button
                  type="button"
                  className="geotiff-modal-close"
                  onClick={() => setDownloadState({ status: 'idle', error: '' })}
                >
                  Cerrar
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
