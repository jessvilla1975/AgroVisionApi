import { useEffect, useMemo, useRef, useState } from 'react';
import OrthophotoPlane from './OrthophotoPlane';
import './StonesDetectionPanel.css';

function DownloadTifButton({ project }) {
  const [loading, setLoading] = useState(false);

  async function handleDownload() {
    if (loading) return;
    setLoading(true);
    try {
      const url = `http://localhost:4000/api/projects/${project}/detection/stones/download-tif`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${project}_piedras_detecciones.tif`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch (err) {
      alert(`No se pudo descargar el TIF: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <button className="stones-download-tif-btn" onClick={handleDownload} disabled={loading}>
      {loading ? (
        <>
          <span className="stones-spin">⏳</span> Generando TIF...
        </>
      ) : (
        <>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
          Descargar TIF anotado
        </>
      )}
    </button>
  );
}

const API   = 'http://localhost:4000/api';
const WS_URL = 'ws://localhost:4000';

export default function StonesDetectionPanel({ project, refreshTrigger, onImageClick, orthophotoBounds }) {
  const [running,  setRunning]  = useState(false);
  const [phase,    setPhase]    = useState('');   // 'preprocess' | 'detection' | ''
  const [progCur,  setProgCur]  = useState(0);
  const [progTot,  setProgTot]  = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [result,   setResult]   = useState({ total_tiles: 0, total_detections: 0, detections: [] });
  const wsRef = useRef(null);

  const orthophotoPreviewUrl = project
    ? `${API}/projects/${project}/orthophoto/preview?t=${refreshTrigger}-${result.total_detections}`
    : '';

  /* Load existing results when project changes */
  useEffect(() => {
    if (!project) return;
    fetch(`${API}/projects/${project}/detection/stones`)
      .then((r) => r.json())
      .then((d) => setResult(d || { total_tiles: 0, total_detections: 0, detections: [] }))
      .catch(() => setResult({ total_tiles: 0, total_detections: 0, detections: [] }));
  }, [project, refreshTrigger]);

  /* WebSocket: listen for real-time progress from the server */
  useEffect(() => {
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }

      if (msg.type === 'stones_detection_progress') {
        setPhase(msg.phase);
        setProgCur(msg.current ?? 0);
        setProgTot(msg.total ?? 0);
        if (msg.phase === 'preprocess') {
          setStatusMsg(`Preprocesando tile ${msg.current}/${msg.total}: ${msg.filename ?? ''}`);
        } else {
          setStatusMsg(`Detectando tile ${msg.current}/${msg.total} — ${msg.detections ?? 0} det. en este tile`);
        }
      }

      if (msg.type === 'stones_detection') {
        if (msg.status === 'completed') {
          setRunning(false);
          setPhase('');
          setProgCur(0);
          setProgTot(0);
          setStatusMsg('Detección completada.');
          // Reload results
          fetch(`${API}/projects/${project}/detection/stones`)
            .then((r) => r.json())
            .then((d) => setResult(d || { total_tiles: 0, total_detections: 0, detections: [] }))
            .catch(() => {});
        }
        if (msg.status === 'error') {
          setRunning(false);
          setPhase('');
          setStatusMsg(`Error: ${msg.message}`);
        }
        if (msg.status === 'starting' || msg.status === 'processing') {
          setStatusMsg(msg.message ?? '');
        }
      }
    };

    return () => ws.close();
  }, [project]);

  const pct = progTot > 0 ? Math.round((progCur / progTot) * 100) : 0;

  /* Group detections by tile for the grid */
  const detectionsByTile = useMemo(() => {
    const by = new Map();
    for (const det of result.detections || []) {
      if (!by.has(det.tile)) by.set(det.tile, []);
      by.get(det.tile).push(det);
    }
    return Array.from(by.entries()).map(([tile, dets]) => ({ tile, count: dets.length }));
  }, [result]);

  /* Statistics derived from detections */
  const stats = useMemo(() => {
    const dets = result.detections || [];
    if (dets.length === 0) return null;
    const confs = dets.map(d => d.confidence);
    const avg = confs.reduce((s, c) => s + c, 0) / confs.length;
    const max = Math.max(...confs);
    const min = Math.min(...confs);
    const tilesWithDet = detectionsByTile.length;
    const avgPerTile = dets.length / (tilesWithDet || 1);
    // confidence buckets: low <0.4, mid 0.4-0.7, high >0.7
    const high = confs.filter(c => c >= 0.7).length;
    const mid  = confs.filter(c => c >= 0.4 && c < 0.7).length;
    const low  = confs.filter(c => c < 0.4).length;
    return { avg, max, min, tilesWithDet, avgPerTile, high, mid, low, total: dets.length };
  }, [result, detectionsByTile]);

  /* Convert pixel bboxes → geo coords for Mapbox */
  const mapDetectionBoxes = useMemo(() => {
    if (!orthophotoBounds || !result?.source_width || !result?.source_height) return [];
    const [[minLat, minLon], [maxLat, maxLon]] = orthophotoBounds;
    const w = Number(result.source_width);
    const h = Number(result.source_height);
    const lonRange = maxLon - minLon;
    const latRange = maxLat - minLat;
    if (!w || !h || !lonRange || !latRange) return [];

    return (result.detections || []).map((det) => {
      const b = det.bbox_global;
      const minBoxLon = minLon + (Number(b.x1) / w) * lonRange;
      const maxBoxLon = minLon + (Number(b.x2) / w) * lonRange;
      const maxBoxLat = maxLat - (Number(b.y1) / h) * latRange;
      const minBoxLat = maxLat - (Number(b.y2) / h) * latRange;
      return [minBoxLon, minBoxLat, maxBoxLon, maxBoxLat];
    });
  }, [result, orthophotoBounds]);

  async function handleRunDetection() {
    if (!project) return;
    setRunning(true);
    setPhase('preprocess');
    setProgCur(0);
    setProgTot(0);
    setStatusMsg('Iniciando pipeline de piedras...');
    try {
      await fetch(`${API}/projects/${project}/detection/stones`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conf: 0.25 }),
      });
    } catch {
      setStatusMsg('Error iniciando detección.');
      setRunning(false);
    }
  }

  return (
    <div className="stones-detection-panel">

      {/* ── Toolbar ── */}
      <div className="stones-toolbar">
        <div className="stones-toolbar-row">
          <button
            className="stones-run-btn"
            onClick={handleRunDetection}
            disabled={!project || running}
          >
            {running ? 'Procesando detección...' : 'Ejecutar detección de piedras'}
          </button>
          {result.total_detections > 0 && !running && (
            <DownloadTifButton project={project} />
          )}
        </div>

        {running && (
          <div className="stones-progress-wrap">
            <div className="stones-progress-header">
              <span className="stones-phase-label">
                {phase === 'preprocess' ? 'Preprocesando' : 'Detectando'}
              </span>
              <span className="stones-phase-pct">{pct}%</span>
            </div>
            <div className="stones-progress-bar">
              <div
                className={`stones-progress-fill ${phase === 'detection' ? 'detection' : ''}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="stones-progress-detail">{statusMsg}</div>
          </div>
        )}

        {!running && statusMsg && (
          <div className="stones-status-msg">{statusMsg}</div>
        )}
      </div>

      {/* ── Two-column: tiles | map ── */}
      <div className="stones-two-col">

        {/* Columna izquierda — polígonos con bounding boxes */}
        <div className="stones-col stones-col-tiles">
          <div className="stones-col-header">
            <span className="stones-col-badge stones-col-badge--tiles">Polígonos</span>
            <h4>Detecciones por tile</h4>
            {detectionsByTile.length > 0 && (
              <span className="stones-col-count">{detectionsByTile.length} tiles</span>
            )}
          </div>
          {detectionsByTile.length === 0 ? (
            <div className="stones-empty">Aún no hay detecciones. Ejecuta el proceso para ver los resultados.</div>
          ) : (
            <div className="stones-tiles-grid">
              {detectionsByTile.slice(0, 120).map((item) => {
                const src = `${API}/projects/${project}/detection/stones/tiles/${encodeURIComponent(item.tile)}`;
                return (
                  <button
                    key={item.tile}
                    className="stones-tile-card"
                    title={`${item.tile} — ${item.count} detecciones`}
                    onClick={() => onImageClick?.(src, `${item.tile} (${item.count} det.)`)}
                  >
                    <div className="stones-tile-thumb">
                      <img src={src} alt={item.tile} loading="lazy" />
                      <div className="stones-tile-overlay">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M15 3h6v6"/><path d="M10 14L21 3"/><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/>
                        </svg>
                      </div>
                    </div>
                    <div className="stones-tile-meta">
                      <span className="stones-tile-name">{item.tile.replace(/\.[^.]+$/, '')}</span>
                      <span className="stones-tile-count">{item.count}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Columna derecha — Mapbox */}
        <div className="stones-col stones-col-map">
          <div className="stones-col-header">
            <span className="stones-col-badge stones-col-badge--map">Mapa</span>
            <h4>Ortomosaico completo</h4>
          </div>
          <div className="stones-map-wrap">
            {orthophotoBounds ? (
              <OrthophotoPlane
                imageUrl={orthophotoPreviewUrl}
                bounds={orthophotoBounds}
                detectionBoxes={mapDetectionBoxes}
              />
            ) : (
              <div className="stones-empty stones-empty--map">
                No hay ortomosaico georreferenciado disponible.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Statistics bar ── */}
      {stats && (
        <div className="stones-stats-bar">
          <div className="stones-stat-item">
            <span className="stones-stat-value stones-stat-value--total">{stats.total}</span>
            <span className="stones-stat-label">Piedras detectadas</span>
          </div>
          <div className="stones-stat-divider" />
          <div className="stones-stat-item">
            <span className="stones-stat-value">{(stats.avg * 100).toFixed(1)}%</span>
            <span className="stones-stat-label">Confianza promedio</span>
          </div>
          <div className="stones-stat-divider" />
          <div className="stones-stat-item">
            <span className="stones-stat-value stones-stat-value--max">{(stats.max * 100).toFixed(1)}%</span>
            <span className="stones-stat-label">Confianza máxima</span>
          </div>
          <div className="stones-stat-divider" />
          <div className="stones-stat-item">
            <span className="stones-stat-value stones-stat-value--min">{(stats.min * 100).toFixed(1)}%</span>
            <span className="stones-stat-label">Confianza mínima</span>
          </div>
          <div className="stones-stat-divider" />
          <div className="stones-stat-item">
            <span className="stones-stat-value">{stats.tilesWithDet}</span>
            <span className="stones-stat-label">Tiles con detección</span>
          </div>
          <div className="stones-stat-divider" />
          <div className="stones-stat-item">
            <span className="stones-stat-value">{stats.avgPerTile.toFixed(1)}</span>
            <span className="stones-stat-label">Prom. por tile</span>
          </div>
          <div className="stones-stat-divider" />
          <div className="stones-stat-item stones-stat-item--conf-dist">
            <div className="stones-conf-dist">
              <span className="stones-conf-high" title="Confianza alta ≥70%">{stats.high} alta</span>
              <span className="stones-conf-mid"  title="Confianza media 40–70%">{stats.mid} media</span>
              <span className="stones-conf-low"  title="Confianza baja <40%">{stats.low} baja</span>
            </div>
            <span className="stones-stat-label">Distribución confianza</span>
          </div>
        </div>
      )}

    </div>
  );
}
