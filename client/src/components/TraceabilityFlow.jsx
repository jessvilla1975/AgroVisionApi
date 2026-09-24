import { useEffect, useMemo, useState } from 'react';
import { TRACE_ORDER, TRACE_LABELS } from './historialData';
import './TraceabilityFlow.css';

const STORAGE_KEY = 'agrovision_intervenciones';

const INTERV_STATUS = {
  exitosa: { label: 'Exitosa', cls: 'ok' },
  parcial: { label: 'Parcial', cls: 'warn' },
  pendiente: { label: 'Pendiente', cls: 'pending' },
};

const INTERV_TYPES = [
  'Retiro de piedras',
  'Resiembra',
  'Control de malezas',
  'Control fitosanitario',
  'Fertilización',
  'Riego correctivo',
  'Otro',
];

const NODE_ICONS = {
  project: <path d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-4" />,
  lote: <><path d="M3 6l9-3 9 3-9 3-9-3z" /><path d="M3 6v6l9 3 9-3V6" /><path d="M3 12v6l9 3 9-3v-6" /></>,
  ciclo: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  vuelo: <><circle cx="7.5" cy="8" r="2" /><circle cx="16.5" cy="8" r="2" /><circle cx="7.5" cy="17" r="2" /><circle cx="16.5" cy="17" r="2" /><rect x="9" y="10" width="6" height="5" rx="1" /></>,
  ortomosaico: <><polygon points="3 8 21 8 21 18 14 21 10 21 3 18" /><line x1="10" x2="10" y1="8" y2="21" /></>,
  resultados: <><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.75" /></>,
  intervenciones: <><path d="M3 21h18" /><path d="M7 16v4" /><path d="M12 10v10" /><path d="M17 6v14" /></>,
  decisiones: <><path d="m9 11 3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>,
};

function loadStore() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; }
  catch { return {}; }
}

function fileToDataUrl(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

/* Construye la cadena de trazabilidad a partir de datos reales del proyecto. */
function buildChain(project, m, interventions) {
  const piedras = m?.piedras;
  const despob = m?.despoblacion;

  const resultParts = [];
  if (piedras) resultParts.push(`${piedras.total} piedras`);
  if (despob) resultParts.push(`${despob.pct.toFixed(1)}% despoblada`);
  const resultMeta = resultParts.length ? resultParts.join(' · ') : 'Sin detecciones ejecutadas';

  const ivCount = interventions.length;
  const lastIv = interventions[0];

  return {
    project: {
      label: project,
      meta: `${m?.hasOrtho ? 'Con ortomosaico' : 'Sin ortomosaico'}${m?.hasImages ? ' · con imágenes' : ''}`,
      detail: {
        title: `Proyecto — ${project}`,
        fields: [
          ['Imágenes cargadas', m?.hasImages ? 'Sí' : 'No'],
          ['Ortomosaico', m?.hasOrtho ? 'Disponible' : 'No generado'],
          ['Polígonos', m?.hasPolygons ? 'Sí' : 'No'],
        ],
        note: 'Unidad base del historial. Cada proyecto agrupa su captura, ortomosaico y resultados.',
      },
    },
    lote: {
      label: 'Área monitoreada',
      meta: '1 lote por proyecto',
      detail: {
        title: 'Lote / Área monitoreada',
        fields: [['Cobertura', 'Definida por los polígonos del proyecto'], ['Cultivo', 'Caña de azúcar']],
        note: 'La delimitación proviene de los polígonos del ortomosaico.',
      },
    },
    ciclo: {
      label: 'Ciclo actual',
      meta: 'Último análisis vigente',
      detail: {
        title: 'Ciclo de análisis',
        fields: [['Estado', resultParts.length ? 'Con resultados' : 'Sin resultados']],
        note: 'El sistema aún no gestiona múltiples ciclos por proyecto; se muestra el análisis vigente.',
      },
    },
    vuelo: {
      label: m?.hasImages ? 'Captura cargada' : 'Sin captura',
      meta: m?.hasImages ? 'Imágenes de dron disponibles' : 'No hay imágenes',
      detail: {
        title: 'Vuelo / Captura',
        fields: [['Imágenes', m?.hasImages ? 'Cargadas' : 'No cargadas']],
        note: 'Origen de la fotogrametría que genera el ortomosaico.',
      },
    },
    ortomosaico: {
      label: m?.hasOrtho ? 'GeoTIFF disponible' : 'No generado',
      meta: m?.hasOrtho ? 'Insumo para detección' : 'Requiere procesamiento',
      detail: {
        title: 'Ortomosaico',
        fields: [['Estado', m?.hasOrtho ? 'Generado (GeoTIFF)' : 'Pendiente']],
        note: 'Sobre el ortomosaico se ejecutan los módulos de detección.',
      },
    },
    resultados: {
      label: resultParts.length ? 'Resultados disponibles' : 'Sin resultados',
      meta: resultMeta,
      detail: {
        title: 'Resultados de detección',
        fields: [
          ['Piedras', piedras ? `${piedras.total} detecciones` : 'Sin ejecutar'],
          ['Despoblación', despob ? `${despob.pct.toFixed(1)}% del área` : 'Sin ejecutar'],
        ],
        note: 'Capas exportables como GeoJSON y GeoTIFF anotado por módulo.',
      },
    },
    intervenciones: {
      label: ivCount ? `${ivCount} intervención(es)` : 'Sin registro',
      meta: lastIv ? `Última: ${lastIv.type} (${lastIv.date})` : 'Agrega desde el botón superior',
      detail: { title: 'Intervenciones en campo', custom: 'interventions' },
    },
    decisiones: {
      label: 'Definidas por el equipo',
      meta: 'A partir de los resultados',
      detail: {
        title: 'Decisiones tomadas',
        fields: [['Base', resultParts.length ? 'Resultados del proyecto' : 'Pendiente de resultados']],
        note: 'Las decisiones agronómicas se sustentan en el contexto histórico y los resultados.',
      },
    },
  };
}

const EMPTY_FORM = {
  date: new Date().toISOString().slice(0, 10),
  type: INTERV_TYPES[0],
  responsible: '',
  products: '',
  result: '',
  status: 'exitosa',
  evidenceName: '',
  evidenceData: '',
};

export default function TraceabilityFlow({ projects = [], selectedProjects = [], onGoToComparison }) {
  const [activeNode, setActiveNode] = useState(null);
  const [activeProject, setActiveProject] = useState(selectedProjects[0] || '');
  const [store, setStore] = useState(loadStore);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // El proyecto en foco proviene de la selección hecha en "Comparación".
  const selectedProject =
    activeProject && selectedProjects.includes(activeProject)
      ? activeProject
      : selectedProjects[0] || '';

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  }, [store]);

  useEffect(() => {
    setActiveNode(null);
  }, [selectedProject]);

  const metrics = useMemo(
    () => projects.find((p) => p.name === selectedProject) || null,
    [projects, selectedProject]
  );

  const interventions = useMemo(
    () => store[selectedProject] || [],
    [store, selectedProject]
  );

  const chain = useMemo(
    () => (selectedProject && metrics ? buildChain(selectedProject, metrics, interventions) : null),
    [selectedProject, metrics, interventions]
  );

  function openModal() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(iv) {
    setEditingId(iv.id);
    setForm({
      date: iv.date,
      type: iv.type,
      responsible: iv.responsible,
      products: iv.products || '',
      result: iv.result || '',
      status: iv.status,
      evidenceName: iv.evidenceName || '',
      evidenceData: iv.evidenceData || '',
    });
    setModalOpen(true);
  }

  async function handleEvidence(e) {
    const file = e.target.files?.[0];
    if (!file) { setForm((f) => ({ ...f, evidenceName: '', evidenceData: '' })); return; }
    const data = file.type.startsWith('image/') ? await fileToDataUrl(file) : '';
    setForm((f) => ({ ...f, evidenceName: file.name, evidenceData: data || '' }));
  }

  function saveIntervention(e) {
    e.preventDefault();
    if (!form.responsible.trim()) return;
    setSaving(true);
    const base = {
      date: form.date,
      type: form.type,
      responsible: form.responsible.trim(),
      products: form.products.trim(),
      result: form.result.trim(),
      status: form.status,
      evidenceName: form.evidenceName,
      evidenceData: form.evidenceData,
    };
    setStore((prev) => {
      const list = prev[selectedProject] || [];
      const nextList = editingId
        ? list.map((iv) => (iv.id === editingId ? { ...iv, ...base } : iv))
        : [{ id: `iv-${Date.now()}`, ...base }, ...list];
      return { ...prev, [selectedProject]: nextList };
    });
    setSaving(false);
    setModalOpen(false);
    setEditingId(null);
    setActiveNode('intervenciones');
  }

  function deleteIntervention(id) {
    setStore((prev) => ({
      ...prev,
      [selectedProject]: (prev[selectedProject] || []).filter((iv) => iv.id !== id),
    }));
  }

  const addButton = (
    <button type="button" className="trc-add-btn" onClick={openModal} disabled={!selectedProject}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 5v14M5 12h14" />
      </svg>
      Agregar intervención
    </button>
  );

  if (!selectedProject || !chain) {
    return (
      <div className="trc">
        <div className="trc-select-hint">
          Selecciona uno o más proyectos en <strong>Comparación de proyectos</strong> para
          seguir su cadena de trazabilidad.
          {onGoToComparison && (
            <button type="button" className="trc-hint-btn" onClick={onGoToComparison}>
              Ir a Comparación
            </button>
          )}
        </div>
      </div>
    );
  }

  const detail = activeNode ? chain[activeNode].detail : null;

  return (
    <div className="trc">
      {selectedProjects.length > 1 && (
        <div className="trc-project-tabs">
          {selectedProjects.map((name) => (
            <button
              key={name}
              type="button"
              className={`trc-project-tab ${name === selectedProject ? 'active' : ''}`}
              onClick={() => setActiveProject(name)}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <div className="trc-header">
        <p className="trc-intro">
          Cadena de trazabilidad de <strong>{selectedProject}</strong>.
          Cada eslabón es navegable: haz clic para ver su detalle.
        </p>
        {addButton}
      </div>

      <div className="trc-flow">
        {TRACE_ORDER.map((key, i) => {
          const node = chain[key];
          const isActive = activeNode === key;
          return (
            <div className="trc-node-wrap" key={key}>
              <button
                type="button"
                className={`trc-node ${isActive ? 'active' : ''}`}
                onClick={() => setActiveNode(isActive ? null : key)}
              >
                <span className="trc-node-step">{i + 1}</span>
                <span className="trc-node-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    {NODE_ICONS[key]}
                  </svg>
                </span>
                <span className="trc-node-kind">{TRACE_LABELS[key]}</span>
                <span className="trc-node-label">{node.label}</span>
                <span className="trc-node-meta">{node.meta}</span>
              </button>
              {i < TRACE_ORDER.length - 1 && <span className="trc-arrow">→</span>}
            </div>
          );
        })}
      </div>

      {/* ── Drawer lateral ── */}
      <div className={`trc-drawer-overlay ${detail ? 'open' : ''}`} onClick={() => setActiveNode(null)} />
      <aside className={`trc-drawer ${detail ? 'open' : ''}`} aria-hidden={!detail}>
        {detail && (
          <>
            <header className="trc-drawer-header">
              <div>
                <span className="trc-drawer-kind">{TRACE_LABELS[activeNode]}</span>
                <h3>{detail.title}</h3>
              </div>
              <button type="button" className="trc-drawer-close" onClick={() => setActiveNode(null)} aria-label="Cerrar">
                ✕
              </button>
            </header>
            <div className="trc-drawer-body">
              {detail.custom === 'interventions' ? (
                <>
                  <button type="button" className="trc-add-btn trc-add-btn--full" onClick={openModal}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                    Agregar intervención
                  </button>
                  {interventions.length === 0 ? (
                    <p className="trc-iv-empty">Aún no hay intervenciones registradas para este proyecto.</p>
                  ) : (
                    <ul className="trc-iv-list">
                      {interventions.map((iv) => {
                        const st = INTERV_STATUS[iv.status] || INTERV_STATUS.pendiente;
                        return (
                          <li key={iv.id} className="trc-iv-item">
                            <div className="trc-iv-top">
                              <span className="trc-iv-type">{iv.type}</span>
                              <span className={`trc-iv-status ${st.cls}`}>{st.label}</span>
                            </div>
                            <div className="trc-iv-meta">{iv.date} · {iv.responsible}</div>
                            {iv.products && <div className="trc-iv-line"><b>Productos:</b> {iv.products}</div>}
                            {iv.result && <div className="trc-iv-line"><b>Resultado:</b> {iv.result}</div>}
                            {iv.evidenceData && (
                              <img className="trc-iv-evidence" src={iv.evidenceData} alt={iv.evidenceName} />
                            )}
                            {!iv.evidenceData && iv.evidenceName && (
                              <div className="trc-iv-line"><b>Evidencia:</b> {iv.evidenceName}</div>
                            )}
                            <div className="trc-iv-actions">
                              <button type="button" className="trc-iv-edit" onClick={() => openEdit(iv)}>
                                Editar
                              </button>
                              <button type="button" className="trc-iv-del" onClick={() => deleteIntervention(iv.id)}>
                                Eliminar
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              ) : (
                <>
                  <dl className="trc-fields">
                    {detail.fields.map(([k, v]) => (
                      <div className="trc-field" key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="trc-note">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" />
                    </svg>
                    <p>{detail.note}</p>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </aside>

      {/* ── Modal: nueva intervención ── */}
      {modalOpen && (
        <div className="trc-modal-overlay" onClick={() => setModalOpen(false)}>
          <form className="trc-modal" onClick={(e) => e.stopPropagation()} onSubmit={saveIntervention}>
            <header className="trc-modal-header">
              <h3>{editingId ? 'Editar intervención' : 'Nueva intervención'} · {selectedProject}</h3>
              <button type="button" className="trc-drawer-close" onClick={() => setModalOpen(false)} aria-label="Cerrar">✕</button>
            </header>

            <div className="trc-modal-body">
              <div className="trc-form-row">
                <label className="trc-form-field">
                  <span>Fecha</span>
                  <input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} required />
                </label>
                <label className="trc-form-field">
                  <span>Tipo</span>
                  <select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}>
                    {INTERV_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
              </div>

              <label className="trc-form-field">
                <span>Responsable *</span>
                <input
                  type="text"
                  placeholder="Nombre del responsable"
                  value={form.responsible}
                  onChange={(e) => setForm((f) => ({ ...f, responsible: e.target.value }))}
                  required
                />
              </label>

              <label className="trc-form-field">
                <span>Productos / insumos (opcional)</span>
                <input
                  type="text"
                  placeholder="Ej. Glifosato 480 SL · 2.5 L/ha"
                  value={form.products}
                  onChange={(e) => setForm((f) => ({ ...f, products: e.target.value }))}
                />
              </label>

              <label className="trc-form-field">
                <span>Resultado (opcional)</span>
                <textarea
                  rows={2}
                  placeholder="Resultado obtenido de la intervención"
                  value={form.result}
                  onChange={(e) => setForm((f) => ({ ...f, result: e.target.value }))}
                />
              </label>

              <div className="trc-form-row">
                <label className="trc-form-field">
                  <span>Estado</span>
                  <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                    {Object.entries(INTERV_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </label>
                <label className="trc-form-field">
                  <span>Evidencia (opcional)</span>
                  <input type="file" accept="image/*" onChange={handleEvidence} />
                </label>
              </div>

              {form.evidenceData && (
                <img className="trc-iv-evidence" src={form.evidenceData} alt="Evidencia" />
              )}
            </div>

            <footer className="trc-modal-footer">
              <button type="button" className="trc-btn-cancel" onClick={() => setModalOpen(false)}>Cancelar</button>
              <button type="submit" className="trc-btn-save" disabled={saving || !form.responsible.trim()}>
                {editingId ? 'Guardar cambios' : 'Guardar intervención'}
              </button>
            </footer>
          </form>
        </div>
      )}
    </div>
  );
}
