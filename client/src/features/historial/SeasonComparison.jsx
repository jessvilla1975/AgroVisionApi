import { useEffect, useMemo, useRef, useState } from 'react';
import { MODULE_META, MODULE_KEYS, metricValue } from './historialData';
import {
  stonesOverlayUrl,
  despoblacionOverlayUrl,
  orthophotoPreviewUrl
} from '../detection/api/detectionApi';
import ZoomableImage from '../../shared/ui/ZoomableImage';
import './SeasonComparison.css';

const PROJECT_COLORS = ['#1fbf8b', '#56a5ff', '#f59e0b', '#b38a58', '#a78bfa', '#f472b6'];

export default function ProjectComparison({ projects, selected, onSelectedChange }) {
  const [metric, setMetric] = useState('piedras');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [projectQuery, setProjectQuery] = useState('');
  const dropdownRef = useRef(null);

  const setSelected = onSelectedChange;

  const chosen = useMemo(
    () => projects.filter((p) => selected.includes(p.name)),
    [projects, selected]
  );

  // Cerrar el desplegable al hacer clic fuera.
  useEffect(() => {
    if (!dropdownOpen) return undefined;
    function onDocClick(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [dropdownOpen]);

  const filteredOptions = useMemo(() => {
    const q = projectQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => p.name.toLowerCase().includes(q));
  }, [projects, projectQuery]);

  function toggle(name) {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  }

  function selectAll() {
    setSelected(filteredOptions.map((p) => p.name));
  }

  function clearAll() {
    setSelected([]);
  }

  const colorOf = (name) =>
    PROJECT_COLORS[projects.findIndex((p) => p.name === name) % PROJECT_COLORS.length];

  // Máximo por métrica para escalar las barras.
  const maxByMetric = useMemo(() => {
    const m = {};
    for (const key of MODULE_KEYS) {
      const vals = chosen.map((p) => metricValue(p, key)).filter((v) => v != null);
      m[key] = Math.max(1, ...vals);
    }
    return m;
  }, [chosen]);

  // Indicadores: primer vs último proyecto seleccionado con datos por métrica.
  const indicators = useMemo(() => {
    return MODULE_KEYS.map((key) => {
      const pts = chosen
        .map((p) => ({ name: p.name, v: metricValue(p, key) }))
        .filter((x) => x.v != null);
      if (pts.length < 2) return { key, insufficient: true, points: pts.length };
      const a = pts[0];
      const b = pts[pts.length - 1];
      const delta = b.v - a.v;
      const pct = a.v === 0 ? 0 : (delta / a.v) * 100;
      return { key, from: a, to: b, delta, pct };
    });
  }, [chosen]);

  const chartH = 200;
  const groupW = 150;
  const barGap = 6;
  const barW =
    chosen.length > 0
      ? Math.max(10, (groupW - 30 - barGap * (chosen.length - 1)) / chosen.length)
      : 20;
  const chartW = Math.max(340, MODULE_KEYS.length * groupW + 50);

  if (projects.length === 0) {
    return (
      <div className="cmp-empty">
        No hay proyectos disponibles todavía.
        Ejecuta una detección para poder comparar.
      </div>
    );
  }

  return (
    <div className="cmp">
      {/* ── Selector de proyectos ── */}
      <div className="cmp-toolbar">
        <div className="cmp-toolbar-group">
          <span className="cmp-toolbar-label">Proyectos</span>
          <div className="cmp-dropdown" ref={dropdownRef}>
            <button
              type="button"
              className={`cmp-dropdown-trigger ${dropdownOpen ? 'open' : ''}`}
              onClick={() => setDropdownOpen((v) => !v)}
            >
              <span className="cmp-dropdown-value">
                {chosen.length === 0
                  ? 'Seleccionar proyectos…'
                  : chosen.length === projects.length
                    ? `Todos los proyectos (${projects.length})`
                    : `${chosen.length} seleccionado(s)`}
              </span>
              <span className="cmp-dropdown-caret">▾</span>
            </button>

            {dropdownOpen && (
              <div className="cmp-dropdown-menu">
                <div className="cmp-dropdown-search">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
                  </svg>
                  <input
                    type="text"
                    placeholder="Buscar proyecto…"
                    value={projectQuery}
                    onChange={(e) => setProjectQuery(e.target.value)}
                    autoFocus
                  />
                </div>

                <div className="cmp-dropdown-actions">
                  <button type="button" onClick={selectAll}>Seleccionar todos</button>
                  <button type="button" onClick={clearAll}>Limpiar</button>
                </div>

                <div className="cmp-dropdown-list">
                  {filteredOptions.length === 0 && (
                    <div className="cmp-dropdown-empty">Sin coincidencias.</div>
                  )}
                  {filteredOptions.map((p) => {
                    const on = selected.includes(p.name);
                    return (
                      <label key={p.name} className="cmp-dropdown-option">
                        <input type="checkbox" checked={on} onChange={() => toggle(p.name)} />
                        <span className="cmp-dropdown-dot" style={{ background: colorOf(p.name) }} />
                        <span className="cmp-dropdown-name">{p.name}</span>
                        {!p.piedras && !p.despoblacion && (
                          <span className="cmp-dropdown-tag">sin datos</span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="cmp-toolbar-group">
          <span className="cmp-toolbar-label">Métrica (ortomosaicos)</span>
          <select
            className="cmp-select"
            value={metric}
            onChange={(e) => setMetric(e.target.value)}
          >
            {MODULE_KEYS.map((k) => (
              <option key={k} value={k}>{MODULE_META[k].label}</option>
            ))}
          </select>
        </div>
      </div>

      {chosen.length === 0 ? (
        <div className="cmp-empty">Selecciona al menos un proyecto para comparar.</div>
      ) : (
        <>
          {/* ── Indicadores de evolución ── */}
          <div className="cmp-indicators">
            {indicators.map((ind) => {
              const meta = MODULE_META[ind.key];
              if (ind.insufficient) {
                return (
                  <div key={ind.key} className="cmp-indicator">
                    <span className="cmp-indicator-name" style={{ color: meta.color }}>
                      {meta.label}
                    </span>
                    <span className="cmp-indicator-hint-inline">
                      Se necesitan 2+ proyectos con datos para comparar.
                    </span>
                  </div>
                );
              }
              const improved = ind.delta <= 0; // menos incidencia = mejor
              return (
                <div key={ind.key} className="cmp-indicator">
                  <span className="cmp-indicator-name" style={{ color: meta.color }}>
                    {meta.label}
                  </span>
                  <span className="cmp-indicator-values">
                    {ind.from.v} → {ind.to.v}
                    <em>{meta.unit}</em>
                  </span>
                  <span className="cmp-indicator-projects">
                    {ind.from.name} → {ind.to.name}
                  </span>
                  <span className={`cmp-indicator-delta ${improved ? 'good' : 'bad'}`}>
                    {improved ? '▼' : '▲'} {Math.abs(ind.pct).toFixed(0)}%
                  </span>
                </div>
              );
            })}
          </div>

          {/* ── Gráfica comparativa ── */}
          <div className="cmp-card">
            <div className="cmp-card-header">
              <h4>Comparación de incidencias por proyecto</h4>
              <div className="cmp-legend">
                {chosen.map((p) => (
                  <span key={p.name} className="cmp-legend-item">
                    <i style={{ background: colorOf(p.name) }} />
                    {p.name}
                  </span>
                ))}
              </div>
            </div>
            <div className="cmp-chart-scroll">
              <svg
                className="cmp-chart"
                width={chartW}
                height={chartH + 46}
                role="img"
                aria-label="Gráfica comparativa por proyecto"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((g) => (
                  <line
                    key={g}
                    x1="34" x2={chartW}
                    y1={10 + chartH - g * chartH}
                    y2={10 + chartH - g * chartH}
                    className="cmp-grid"
                  />
                ))}
                {MODULE_KEYS.map((key, gi) => {
                  const gx = 40 + gi * groupW;
                  return (
                    <g key={key}>
                      {chosen.map((p, si) => {
                        const v = metricValue(p, key);
                        const has = v != null;
                        const h = has ? (v / maxByMetric[key]) * chartH : 0;
                        const x = gx + 14 + si * (barW + barGap);
                        const y = 10 + chartH - h;
                        return (
                          <g key={p.name}>
                            {has ? (
                              <rect
                                x={x} y={y} width={barW} height={h}
                                rx="3" fill={colorOf(p.name)} className="cmp-bar"
                              >
                                <title>{`${p.name} · ${MODULE_META[key].label}: ${v} ${MODULE_META[key].unit}`}</title>
                              </rect>
                            ) : (
                              <rect
                                x={x} y={10 + chartH - 3} width={barW} height={3}
                                rx="1" className="cmp-bar-empty"
                              >
                                <title>{`${p.name} · ${MODULE_META[key].label}: sin datos`}</title>
                              </rect>
                            )}
                            <text x={x + barW / 2} y={has ? y - 4 : 10 + chartH - 6} className="cmp-bar-val">
                              {has ? v : '—'}
                            </text>
                          </g>
                        );
                      })}
                      <text x={gx + groupW / 2} y={chartH + 30} className="cmp-axis-x">
                        {MODULE_META[key].label} ({MODULE_META[key].unit})
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* ── Comparación de ortomosaicos etiquetados lado a lado ── */}
          <div className="cmp-card">
            <div className="cmp-card-header">
              <h4>Ortomosaicos etiquetados · {MODULE_META[metric].label}</h4>
            </div>
            <div className="cmp-ortho-row">
              {chosen.map((p) => {
                const v = metricValue(p, metric);
                const hasMetric = v != null;
                // Overlay etiquetado según el módulo seleccionado.
                const overlayUrl = hasMetric
                  ? metric === 'piedras'
                    ? stonesOverlayUrl(p.name)
                    : despoblacionOverlayUrl(p.name)
                  : p.hasOrtho
                    ? orthophotoPreviewUrl(p.name, 'hist')
                    : null;
                return (
                  <figure key={p.name} className="cmp-ortho">
                    <div className="cmp-ortho-frame">
                      {hasMetric && (
                        <span className="cmp-ortho-badge" style={{ background: MODULE_META[metric].color }}>
                          {MODULE_META[metric].label} detectado
                        </span>
                      )}
                      {overlayUrl ? (
                        <ZoomableImage
                          src={overlayUrl}
                          alt={`${MODULE_META[metric].label} — ${p.name}`}
                          fallback={(
                            <div className="cmp-ortho-fallback" style={{ display: 'flex' }}>
                              {hasMetric ? 'Overlay no disponible' : 'Vista previa no disponible'}
                              <span>{p.name}</span>
                            </div>
                          )}
                        />
                      ) : (
                        <div className="cmp-ortho-fallback" style={{ display: 'flex' }}>
                          {p.hasOrtho ? `Sin datos de ${MODULE_META[metric].label.toLowerCase()}` : 'Sin ortomosaico'}
                          <span>{p.name}</span>
                        </div>
                      )}
                    </div>
                    <figcaption>
                      <strong>{p.name}</strong>
                      <span>
                        {MODULE_META[metric].label}:{' '}
                        {hasMetric ? `${v} ${MODULE_META[metric].unit}` : 'sin datos'}
                      </span>
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
