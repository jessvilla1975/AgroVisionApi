import { useCallback, useEffect, useMemo, useState } from 'react';
import ProjectComparison from './SeasonComparison';
import ResultsHistoryTable from './InterventionsTable';
import TraceabilityFlow from './TraceabilityFlow';
import RecommendationsPanel from './RecommendationsPanel';
import { fetchProjectsWithMetrics } from './historialData';
import './HistorialPanel.css';

const TABS = [
  { id: 'comparacion', label: 'Comparación de proyectos' },
  { id: 'resultados', label: 'Historial de resultados' },
  { id: 'trazabilidad', label: 'Trazabilidad' },
  { id: 'sugerencias', label: 'Sugerencias' },
];

export default function HistorialPanel() {
  const [tab, setTab] = useState('comparacion');
  const [projects, setProjects] = useState([]);
  const [selectedProjects, setSelectedProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    fetchProjectsWithMetrics()
      .then((data) => setProjects(data))
      .catch((e) => setError(e.message || 'No se pudo cargar el historial'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const summary = useMemo(() => {
    const total = projects.length;
    const conOrto = projects.filter((p) => p.hasOrtho).length;
    const conPiedras = projects.filter((p) => p.piedras).length;
    const conDespob = projects.filter((p) => p.despoblacion).length;
    const totalPiedras = projects.reduce((s, p) => s + (p.piedras?.total || 0), 0);
    return { total, conOrto, conPiedras, conDespob, totalPiedras };
  }, [projects]);

  return (
    <div className="hist">
      {/* ── Encabezado ── */}
      <div className="hist-head">
        <div className="hist-head-titles">
          <h2>Historial y Trazabilidad Agronómica</h2>
          <p>
            Contexto histórico centralizado a partir de tus proyectos reales.
            Módulos operativos hoy: <strong>Piedras</strong> y <strong>Despoblación</strong>.
          </p>
        </div>
        <button type="button" className="hist-refresh" onClick={load} disabled={loading}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 12a9 9 0 0 1 15-6.7L21 8" /><path d="M21 3v5h-5" />
            <path d="M21 12a9 9 0 0 1-15 6.7L3 16" /><path d="M3 21v-5h5" />
          </svg>
          {loading ? 'Cargando…' : 'Actualizar'}
        </button>
      </div>

      {/* ── KPIs reales ── */}
      <div className="hist-summary">
        <div className="hist-kpi">
          <span className="hist-kpi-value">{summary.total}</span>
          <span className="hist-kpi-label">Proyectos</span>
        </div>
        <div className="hist-kpi">
          <span className="hist-kpi-value">{summary.conOrto}</span>
          <span className="hist-kpi-label">Con ortomosaico</span>
        </div>
        <div className="hist-kpi">
          <span className="hist-kpi-value hist-kpi-value--ok">{summary.conPiedras}</span>
          <span className="hist-kpi-label">Con detección de piedras</span>
        </div>
        <div className="hist-kpi">
          <span className="hist-kpi-value hist-kpi-value--ok">{summary.conDespob}</span>
          <span className="hist-kpi-label">Con despoblación</span>
        </div>
        <div className="hist-kpi">
          <span className="hist-kpi-value">{summary.totalPiedras}</span>
          <span className="hist-kpi-label">Piedras detectadas (total)</span>
        </div>
      </div>

      {/* ── Estados de carga ── */}
      {error && (
        <div className="hist-alert hist-alert--error">
          {error}. Verifica que el servidor esté activo.
        </div>
      )}
      {loading && !error && (
        <div className="hist-alert">Cargando datos de los proyectos…</div>
      )}
      {!loading && !error && projects.length === 0 && (
        <div className="hist-alert">
          No hay proyectos todavía. Crea un proyecto y ejecuta la detección de piedras o despoblación.
        </div>
      )}

      {/* ── Contenido ── */}
      {!loading && !error && projects.length > 0 && (
        <>
          <div className="hist-tabs">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`hist-tab ${tab === t.id ? 'active' : ''}`}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {selectedProjects.length > 0 && tab !== 'comparacion' && tab !== 'resultados' && (
            <div className="hist-selection-note">
              Proyecto(s) del flujo actual:
              {selectedProjects.map((n) => <span key={n} className="hist-selection-pill">{n}</span>)}
              <button type="button" onClick={() => setTab('comparacion')}>Cambiar</button>
            </div>
          )}

          <div className="hist-content">
            {tab === 'comparacion' && (
              <ProjectComparison
                projects={projects}
                selected={selectedProjects}
                onSelectedChange={setSelectedProjects}
              />
            )}
            {tab === 'resultados' && <ResultsHistoryTable projects={projects} />}
            {tab === 'trazabilidad' && (
              <TraceabilityFlow projects={projects} selectedProjects={selectedProjects} onGoToComparison={() => setTab('comparacion')} />
            )}
            {tab === 'sugerencias' && (
              <RecommendationsPanel projects={projects} selectedProjects={selectedProjects} onGoToComparison={() => setTab('comparacion')} />
            )}
          </div>
        </>
      )}
    </div>
  );
}
