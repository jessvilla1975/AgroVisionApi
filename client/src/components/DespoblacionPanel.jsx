import { useEffect, useRef, useState } from 'react';
import OrthophotoCompareView from './OrthophotoCompareView';
import './DespoblacionPanel.css';

const API = 'http://localhost:4000/api';
const WS_URL = 'ws://localhost:4000';

const EMPTY_RESULT = {
  levels: { '1': 0, '2': 0, '3': 0 },
  areas_m2: { '1': 0, '2': 0, '3': 0, despoblada: 0, analizada: 0 },
  despoblada_pct: 0,
};

const LEVEL_META = {
  1: { label: 'Sano', range: 'cobertura buena', cls: 'lvl1' },
  2: { label: 'Moderada', range: 'cobertura parcial', cls: 'lvl2' },
  3: { label: 'Severa', range: 'despoblado', cls: 'lvl3' },
};

export default function DespoblacionPanel({ project, refreshTrigger }) {
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState('');
  const [progCur, setProgCur] = useState(0);
  const [progTot, setProgTot] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [result, setResult] = useState(EMPTY_RESULT);
  const [overlayVersion, setOverlayVersion] = useState(0);
  const [outlineAvailable, setOutlineAvailable] = useState(false);
  const [autoCell, setAutoCell] = useState(true);
  const [spacingM, setSpacingM] = useState(0.5);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const wsRef = useRef(null);

  const areas = result.areas_m2 || EMPTY_RESULT.areas_m2;
  const levels = result.levels || EMPTY_RESULT.levels;
  const hasResults = Number(areas.analizada || 0) > 0;

  const overlayUrl = project && hasResults
    ? `${API}/projects/${project}/detection/despoblacion/overlay?t=${overlayVersion}`
    : '';
  const outlineUrl = project && hasResults
    ? `${API}/projects/${project}/detection/despoblacion/outline?t=${overlayVersion}`
    : '';
  const orthophotoPreviewUrl = project
    ? `${API}/projects/${project}/orthophoto/preview?t=${refreshTrigger}`
    : '';
  const bottomCompareUrl = hasResults && outlineAvailable
    ? outlineUrl
    : orthophotoPreviewUrl;

  useEffect(() => {
    if (!outlineUrl) {
      setOutlineAvailable(false);
      return;
    }
    fetch(outlineUrl, { method: 'HEAD' })
      .then((r) => setOutlineAvailable(r.ok))
      .catch(() => setOutlineAvailable(false));
  }, [outlineUrl]);

  useEffect(() => {
    if (!project) return;
    fetch(`${API}/projects/${project}/detection/despoblacion`)
      .then((r) => r.json())
      .then((d) => {
        setResult(d || EMPTY_RESULT);
        setOverlayVersion(Date.now());
      })
      .catch(() => setResult(EMPTY_RESULT));
  }, [project, refreshTrigger]);

  useEffect(() => {
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }

      if (msg.type === 'despoblacion_progress') {
        setPhase(msg.phase);
        setProgCur(msg.current ?? 0);
        setProgTot(msg.total ?? 0);
        if (msg.phase === 'preprocess') {
          setStatusMsg(`Preprocesando tile ${msg.current}/${msg.total}: ${msg.filename ?? ''}`);
        } else {
          setStatusMsg(`Analizando cobertura ${msg.current}/${msg.total}: ${msg.filename ?? ''}`);
        }
      }

      if (msg.type === 'despoblacion') {
        if (msg.status === 'completed') {
          setRunning(false);
          setPhase('');
          setProgCur(0);
          setProgTot(0);
          setStatusMsg('Detección completada.');
          fetch(`${API}/projects/${project}/detection/despoblacion`)
            .then((r) => r.json())
            .then((d) => {
              setResult(d || EMPTY_RESULT);
              setOverlayVersion(Date.now());
            })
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

  async function handleRunDetection() {
    if (!project) return;
    setRunning(true);
    setPhase('preprocess');
    setProgCur(0);
    setProgTot(0);
    setStatusMsg('Iniciando pipeline de despoblación...');
    try {
      const res = await fetch(`${API}/projects/${project}/detection/despoblacion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          autoCell,
          cellSizeM: Number(spacingM),
        }),
      });
      if (!res.ok) {
        let detail = `Error ${res.status}`;
        try {
          const data = await res.json();
          if (data?.error) detail = data.error;
        } catch { /* ignore */ }
        setStatusMsg(`No se pudo iniciar: ${detail}`);
        setRunning(false);
        setPhase('');
      }
    } catch {
      setStatusMsg('Error iniciando detección (¿servidor activo?).');
      setRunning(false);
      setPhase('');
    }
  }

  return (
    <div className="despob-panel">

      {/* ── Toolbar ── */}
      <div className="despob-toolbar">
        <div className="despob-toolbar-row">
          <button
            className="despob-run-btn"
            onClick={handleRunDetection}
            disabled={!project || running}
          >
            {running ? 'Procesando detección...' : 'Ejecutar detección de despoblación'}
          </button>

          <button
            type="button"
            className="despob-advanced-toggle"
            onClick={() => setShowAdvanced((v) => !v)}
            disabled={running}
          >
            <span className={`despob-caret ${showAdvanced ? 'open' : ''}`}>&#9656;</span>
            Ajustes avanzados
          </button>
        </div>

        {showAdvanced && (
          <div className="despob-advanced">
            <label className="despob-check">
              <input
                type="checkbox"
                checked={autoCell}
                disabled={running}
                onChange={(e) => setAutoCell(e.target.checked)}
              />
              <span>Estimar automáticamente el tamaño de celda de la cuadrícula</span>
            </label>
            {!autoCell && (
              <div className="despob-params">
                <label className="despob-param">
              <span> Tamaño de celda de la cuadrícula (m)</span>
                  <input
                    type="number"
                    min="0.1"
                    max="5"
                    step="0.05"
                    value={spacingM}
                    disabled={running}
                    onChange={(e) => setSpacingM(e.target.value)}
                  />
                </label>
              </div>
            )}
            <p className="despob-advanced-hint">
              La cobertura se promedia sobre varias hileras y cada celda se compara con su
              <strong> vecindario inmediato</strong>, no con el promedio global del lote. Así los
              pasillos normales no se marcan como despoblación y solo resaltan huecos reales.
            </p>
          </div>
        )}

        {running && (
          <div className="despob-progress-wrap">
            <div className="despob-progress-header">
              <span className="despob-phase-label">
                {phase === 'preprocess' ? 'Preprocesando' : 'Analizando cobertura'}
              </span>
              <span className="despob-phase-pct">{pct}%</span>
            </div>
            <div className="despob-progress-bar">
              <div
                className={`despob-progress-fill ${phase === 'detection' ? 'detection' : ''}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="despob-progress-detail">{statusMsg}</div>
          </div>
        )}

        {!running && statusMsg && (
          <div className="despob-status-msg">{statusMsg}</div>
        )}
      </div>

      {/* ── Comparación visual ── */}
      <div className="despob-map-section">
        <div className="despob-col-header">
          <span className="despob-col-badge">Comparación</span>
          <h4>Resultado de despoblación vs ortomosaico</h4>
          <div className="despob-legend">
            {Object.entries(LEVEL_META).map(([lvl, meta]) => (
              <span key={lvl} className={`despob-legend-item ${meta.cls}`}>
                <i className="despob-legend-swatch" />
                {meta.label} ({meta.range})
              </span>
            ))}
          </div>
        </div>
        <div className="despob-map-wrap">
          {project ? (
            <OrthophotoCompareView
              topImageUrl={hasResults ? overlayUrl : ''}
              bottomImageUrl={bottomCompareUrl}
              topLabel="Mapa de despoblación (cuadrícula por celda)"
              bottomLabel={hasResults && outlineAvailable
                ? 'Ortomosaico original (misma cuadrícula; amarillo/rojo = despoblación)'
                : 'Ortomosaico original'}
              topPlaceholder="Ejecuta la detección para ver el mapa de despoblación."
            />
          ) : (
            <div className="despob-empty despob-empty--map">
              Selecciona un proyecto para visualizar el ortomosaico.
            </div>
          )}
        </div>
      </div>

      {/* ── Statistics bar ── */}
      {hasResults && (
        <div className="despob-stats-bar">
          <div className="despob-stat-item">
            <span className="despob-stat-value despob-stat-value--total">
              {Number(result.despoblada_pct || 0).toFixed(1)}%
            </span>
            <span className="despob-stat-label">Área despoblada</span>
          </div>
          <div className="despob-stat-divider" />
          <div className="despob-stat-item">
            <span className="despob-stat-value">{Number(areas.despoblada || 0).toFixed(0)} m²</span>
            <span className="despob-stat-label">Superficie despoblada</span>
          </div>
          <div className="despob-stat-divider" />
          <div className="despob-stat-item">
            <span className="despob-stat-value despob-lvl1-text">{Number(areas['1'] || 0).toFixed(0)} m²</span>
            <span className="despob-stat-label">Sano (verde)</span>
          </div>
          <div className="despob-stat-divider" />
          <div className="despob-stat-item">
            <span className="despob-stat-value despob-lvl2-text">{Number(areas['2'] || 0).toFixed(0)} m²</span>
            <span className="despob-stat-label">Moderada (amarillo)</span>
          </div>
          <div className="despob-stat-divider" />
          <div className="despob-stat-item">
            <span className="despob-stat-value despob-lvl3-text">{Number(areas['3'] || 0).toFixed(0)} m²</span>
            <span className="despob-stat-label">Severa (rojo)</span>
          </div>
          <div className="despob-stat-divider" />
          <div className="despob-stat-item">
            <span className="despob-stat-value">{Number(result.baseline_coverage ? result.baseline_coverage * 100 : 0).toFixed(0)}%</span>
            <span className="despob-stat-label">Cobertura base sana</span>
          </div>
        </div>
      )}

    </div>
  );
}
