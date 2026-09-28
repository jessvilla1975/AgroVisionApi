import { useMemo, useState } from 'react';
import { buildRecommendations, PRIORITY_META, MODULE_META } from './historialData';
import './RecommendationsPanel.css';

const MODULE_LABEL = {
  piedras: 'Piedras',
  despoblacion: 'Despoblación',
  general: 'General',
};

export default function RecommendationsPanel({ projects, selectedProjects = [], onGoToComparison }) {
  const [priorityFilter, setPriorityFilter] = useState('');

  // Solo los proyectos elegidos en "Comparación de proyectos" alimentan las sugerencias.
  const scoped = useMemo(
    () => projects.filter((p) => selectedProjects.includes(p.name)),
    [projects, selectedProjects]
  );

  const all = useMemo(() => buildRecommendations(scoped), [scoped]);

  const filtered = useMemo(
    () =>
      all.filter((r) => {
        if (priorityFilter && r.priority !== priorityFilter) return false;
        return true;
      }),
    [all, priorityFilter]
  );

  const counts = useMemo(() => {
    const c = { alta: 0, media: 0, baja: 0 };
    for (const r of all) c[r.priority] += 1;
    return c;
  }, [all]);

  if (selectedProjects.length === 0) {
    return (
      <div className="rec-empty">
        Selecciona uno o más proyectos en <strong>Comparación de proyectos</strong> para
        ver sugerencias basadas en ese flujo.
        {onGoToComparison && (
          <button type="button" className="rec-empty-btn" onClick={onGoToComparison}>
            Ir a Comparación
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="rec">
      <div className="rec-head">
        <p className="rec-intro">
          Sugerencias generadas automáticamente a partir de los datos recolectados
          en los proyectos seleccionados. Priorizadas por impacto agronómico.
        </p>
        <div className="rec-summary">
          <span className="rec-pill high">{counts.alta} alta</span>
          <span className="rec-pill mid">{counts.media} media</span>
          <span className="rec-pill low">{counts.baja} baja</span>
        </div>
      </div>

      <div className="rec-filters">
        <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
          <option value="">Todas las prioridades</option>
          {Object.entries(PRIORITY_META).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
        <span className="rec-count">{filtered.length} sugerencia(s)</span>
      </div>

      {filtered.length === 0 ? (
        <div className="rec-empty">
          No hay sugerencias con esos filtros. Ejecuta detecciones para obtener recomendaciones.
        </div>
      ) : (
        <div className="rec-list">
          {filtered.map((r) => {
            const pr = PRIORITY_META[r.priority];
            const modColor = MODULE_META[r.module]?.color;
            return (
              <div key={r.id} className={`rec-card ${pr.cls}`}>
                <div className="rec-card-top">
                  <span className={`rec-priority ${pr.cls}`}>{pr.label}</span>
                  <span className="rec-tags">
                    <span className="rec-tag rec-tag-module" style={modColor ? { color: modColor } : undefined}>
                      {MODULE_LABEL[r.module] || r.module}
                    </span>
                    <span className="rec-tag rec-tag-project">{r.project}</span>
                  </span>
                </div>
                <h4 className="rec-title">{r.title}</h4>
                <p className="rec-text">{r.text}</p>
                <div className="rec-action">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14" /><path d="m12 5 7 7-7 7" />
                  </svg>
                  <span>{r.action}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
