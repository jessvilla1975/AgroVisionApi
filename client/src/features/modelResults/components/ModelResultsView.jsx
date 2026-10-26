import { useEffect, useMemo, useState } from 'react';
import ImageLightbox from '../../../shared/ui/ImageLightbox';
import LineChart from '../../../shared/ui/LineChart';
import { getModelRun, listModelResults, modelRunFileUrl } from '../api/modelResultsApi';
import ReviewGallery from './ReviewGallery';
import './ModelResultsView.css';

const PAGE_SIZES = [10, 25, 50];

const METRICS = [
  { key: 'mAP50', label: 'mAP50' },
  { key: 'mAP50_95', label: 'mAP50-95' },
  { key: 'precision', label: 'Precisión' },
  { key: 'recall', label: 'Recall' }
];

const CATEGORY_ICONS = { stress: 'eco', stones: 'landscape', weeds: 'grass', custom: 'model_training' };

const PLOT_LABELS = {
  'results.png': 'Curvas de entrenamiento',
  'confusion_matrix.png': 'Matriz de confusión',
  'confusion_matrix_normalized.png': 'Matriz de confusión normalizada',
  'BoxPR_curve.png': 'Curva precisión-recall',
  'PR_curve.png': 'Curva precisión-recall',
  'BoxF1_curve.png': 'Curva F1',
  'F1_curve.png': 'Curva F1',
  'BoxP_curve.png': 'Curva de precisión',
  'P_curve.png': 'Curva de precisión',
  'BoxR_curve.png': 'Curva de recall',
  'R_curve.png': 'Curva de recall',
  'labels.jpg': 'Distribución de etiquetas'
};

function fmt(value) {
  return value === null || value === undefined ? '—' : value.toFixed(3);
}

function metricOf(run, key) {
  return run.best?.[key] ?? -1;
}

function formatDate(iso) {
  return new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
}

function BestCard({ category, runs, metric, onSelect }) {
  const sorted = [...runs].sort((a, b) => metricOf(b, metric) - metricOf(a, metric));
  const best = sorted[0];
  const top = sorted.slice(0, 6);
  const max = Math.max(...top.map((run) => metricOf(run, metric)), 0.01);
  return (
    <article className="mr-best" style={{ '--cat-color': category.color }}>
      <header>
        <span className="material-icons">{CATEGORY_ICONS[category.id] || 'insights'}</span>
        <h3>{category.label}</h3>
        <span className="mr-best-count">{runs.length} entrenamientos</span>
      </header>
      {!best ? (
        <p className="mr-muted">Aún no hay entrenamientos.</p>
      ) : (
        <>
          <button type="button" className="mr-best-main" onClick={() => onSelect(best)}>
            <span className="mr-best-label">Mejor modelo</span>
            <strong title={best.name}>{best.name}</strong>
            <span className="mr-best-value">{fmt(best.best[metric])}</span>
            <span className="mr-muted">{METRICS.find((item) => item.key === metric).label} · época {best.bestEpoch} de {best.epochs}</span>
          </button>
          <div className="mr-best-kpis">
            {METRICS.map((item) => (
              <span key={item.key}>{item.label}<b>{fmt(best.best[item.key])}</b></span>
            ))}
          </div>
          <div className="mr-bars">
            {top.map((run) => (
              <button type="button" key={run.id} className="mr-bar-row" onClick={() => onSelect(run)} title={run.name}>
                <span className="mr-bar-name">{run.name}</span>
                <span className="mr-bar-track">
                  <span className="mr-bar-fill" style={{ width: `${(Math.max(metricOf(run, metric), 0) / max) * 100}%` }} />
                </span>
                <span className="mr-bar-value">{fmt(run.best[metric])}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </article>
  );
}

function RunDetail({ run, onClose }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [openPlot, setOpenPlot] = useState(null);

  useEffect(() => {
    setDetail(null);
    setError('');
    getModelRun(run).then(setDetail).catch((err) => setError(err.message));
  }, [run]);

  const series = detail?.series;
  const losses = series
    ? [
        { key: 'train/box_loss', label: 'box (train)', color: '#56a5ff' },
        { key: 'val/box_loss', label: 'box (val)', color: '#1fbf8b' },
        { key: 'train/cls_loss', label: 'clase (train)', color: '#c084fc' },
        { key: 'val/cls_loss', label: 'clase (val)', color: '#f87171' }
      ].filter((item) => series[item.key])
    : [];

  return (
    <section className="mr-detail">
      <header className="mr-detail-head">
        <div>
          <span className="mr-chip" style={{ '--cat-color': run.categoryColor }}>{run.categoryLabel}</span>
          <h3>{run.name}</h3>
          <p className="mr-muted">
            {run.task === 'segmentation' ? 'Segmentación' : 'Detección'}
            {run.baseModel && ` · ${run.baseModel}`}
            {run.optimizer && ` · ${run.optimizer}`}
            {run.imgsz && ` · ${run.imgsz}px`}
            {` · ${run.epochs}${run.plannedEpochs && run.plannedEpochs !== run.epochs ? ` de ${run.plannedEpochs}` : ''} épocas`}
            {run.trainImages !== null && ` · ${run.trainImages} train / ${run.validImages} valid`}
            {run.testImages ? ` / ${run.testImages} test` : ''}
            {run.sourceProject && ` · proyecto ${run.sourceProject}`}
          </p>
        </div>
        <div className="mr-detail-actions">
          {run.review?.exists && (
            <span className="mr-link mr-link--ghost">
              <span className="material-icons">fact_check</span>
              {run.review.withFalsos} falsos · {run.review.withNoVistas} no vistas
            </span>
          )}
          <button type="button" className="mr-icon-btn" onClick={onClose} aria-label="Cerrar detalle">
            <span className="material-icons">close</span>
          </button>
        </div>
      </header>

      <div className="mr-kpis">
        {METRICS.map((item) => (
          <div key={item.key} className="mr-kpi">
            <span>{item.label}</span>
            <strong>{fmt(run.best[item.key])}</strong>
            <small>última época {fmt(run.last?.[item.key])}</small>
          </div>
        ))}
        <div className="mr-kpi">
          <span>Mejor época</span>
          <strong>{run.bestEpoch}</strong>
          <small>{run.hasWeights ? 'best.pt disponible' : 'sin pesos'}</small>
        </div>
      </div>
      {run.testMetrics && (
        <p className="mr-muted">
          En test (imágenes que el modelo nunca vio al entrenar): precisión {fmt(run.testMetrics.precision)},
          recall {fmt(run.testMetrics.recall)}, mAP50 {fmt(run.testMetrics.mAP50)}, mAP50-95 {fmt(run.testMetrics.mAP50_95)}.
        </p>
      )}
      {run.bestBox && (
        <p className="mr-muted">
          Métricas de máscara. En cajas: mAP50 {fmt(run.bestBox.mAP50)}, mAP50-95 {fmt(run.bestBox.mAP50_95)}.
        </p>
      )}

      {error && <div className="mr-error">{error}</div>}
      {!detail && !error && <p className="mr-muted">Cargando curvas…</p>}
      {series && (
        <div className="mr-charts">
          <LineChart
            title="Métricas de validación"
            x={series.epoch}
            yMax={1}
            marker={run.bestEpoch}
            series={[
              { label: 'mAP50', color: '#f59e0b', values: series.mAP50 },
              { label: 'mAP50-95', color: '#1fbf8b', values: series.mAP50_95 },
              { label: 'Precisión', color: '#56a5ff', values: series.precision },
              { label: 'Recall', color: '#f87171', values: series.recall }
            ]}
          />
          <LineChart
            title="Pérdidas"
            x={series.epoch}
            marker={run.bestEpoch}
            series={losses.map((item) => ({ label: item.label, color: item.color, values: series[item.key] }))}
          />
        </div>
      )}

      {run.plots.length > 0 && (
        <div className="mr-plots">
          {run.plots.map((plot) => (
            <button key={plot} type="button" className="mr-plot" onClick={() => setOpenPlot(plot)}>
              <img src={modelRunFileUrl(run, plot)} alt={PLOT_LABELS[plot] || plot} loading="lazy" />
              <span>{PLOT_LABELS[plot] || plot}</span>
            </button>
          ))}
        </div>
      )}

      <ReviewGallery run={run} />

      {openPlot && (
        <ImageLightbox
          src={modelRunFileUrl(run, openPlot)}
          title={PLOT_LABELS[openPlot] || openPlot}
          downloadName={openPlot}
          onClose={() => setOpenPlot(null)}
        />
      )}
    </section>
  );
}

export default function ModelResultsView() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [metric, setMetric] = useState('mAP50');
  const [category, setCategory] = useState('all');
  const [taskFilter, setTaskFilter] = useState('all');
  const [reviewFilter, setReviewFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedId, setSelectedId] = useState(null);

  function load() {
    setError('');
    listModelResults().then(setData).catch((err) => setError(err.message));
  }

  useEffect(load, []);

  const categories = useMemo(() => data?.categories || [], [data]);
  const runs = useMemo(() => {
    const colors = Object.fromEntries(categories.map((item) => [item.id, item.color]));
    return (data?.runs || []).map((run) => ({ ...run, categoryColor: colors[run.category] }));
  }, [data, categories]);

  const tableRuns = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return runs
      .filter((run) => category === 'all' || run.category === category)
      .filter((run) => taskFilter === 'all' || run.task === taskFilter)
      .filter((run) => {
        if (reviewFilter === 'con') return run.review?.exists;
        if (reviewFilter === 'sin') return !run.review?.exists;
        return true;
      })
      .filter((run) => !needle || run.name.toLowerCase().includes(needle) || run.categoryLabel.toLowerCase().includes(needle))
      .sort((a, b) => metricOf(b, metric) - metricOf(a, metric));
  }, [runs, category, metric, taskFilter, reviewFilter, query]);

  const pageCount = Math.max(1, Math.ceil(tableRuns.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pagedRuns = tableRuns.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => { setPage(1); }, [category, taskFilter, reviewFilter, query, pageSize, metric]);

  const selected = runs.find((run) => run.id === selectedId) || null;

  function select(run) {
    setSelectedId(run.id);
    requestAnimationFrame(() => document.querySelector('.mr-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  return (
    <section className="mr-screen">
      <header className="mr-header">
        <div>
          <h2>Resultados de modelos</h2>
          <p className="mr-muted">
            Métricas de validación de cada entrenamiento guardado. Dos modelos solo se comparan de forma justa si se validaron con el mismo set de imágenes.
          </p>
        </div>
        <div className="mr-controls">
          <label htmlFor="mr-metric">Ordenar por</label>
          <select id="mr-metric" value={metric} onChange={(event) => setMetric(event.target.value)}>
            {METRICS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select>
          <button type="button" className="mr-icon-btn" onClick={load} title="Actualizar">
            <span className="material-icons">refresh</span>
          </button>
        </div>
      </header>

      {error && <div className="mr-error">{error}</div>}
      {!data && !error && <p className="mr-muted">Cargando entrenamientos…</p>}

      {data && (
        <>
          <div className="mr-best-grid">
            {categories.map((item) => (
              <BestCard
                key={item.id}
                category={item}
                runs={runs.filter((run) => run.category === item.id)}
                metric={metric}
                onSelect={select}
              />
            ))}
          </div>

          <div className="mr-table-wrap">
            <div className="mr-tabs" role="tablist">
              <button type="button" className={category === 'all' ? 'active' : ''} onClick={() => setCategory('all')}>
                Todas ({runs.length})
              </button>
              {categories.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={category === item.id ? 'active' : ''}
                  onClick={() => setCategory(item.id)}
                >
                  {item.label} ({runs.filter((run) => run.category === item.id).length})
                </button>
              ))}
            </div>
            <div className="mr-filters">
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar por nombre…"
              />
              <select value={taskFilter} onChange={(event) => setTaskFilter(event.target.value)}>
                <option value="all">Tarea: todas</option>
                <option value="detection">Detección</option>
                <option value="segmentation">Segmentación</option>
              </select>
              <select value={reviewFilter} onChange={(event) => setReviewFilter(event.target.value)}>
                <option value="all">Revisión: todas</option>
                <option value="con">Con revisión</option>
                <option value="sin">Sin revisión</option>
              </select>
              <select value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))}>
                {PAGE_SIZES.map((size) => <option key={size} value={size}>{size} por página</option>)}
              </select>
              <span className="mr-muted">{tableRuns.length} resultados</span>
            </div>
            <table className="mr-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Entrenamiento</th>
                  <th>Categoría</th>
                  <th>Tarea</th>
                  {METRICS.map((item) => (
                    <th key={item.key} className={item.key === metric ? 'mr-sorted' : ''}>{item.label}</th>
                  ))}
                  <th>Época</th>
                  <th>Revisión</th>
                  <th>Fecha</th>
                </tr>
              </thead>
              <tbody>
                {pagedRuns.map((run, index) => (
                  <tr key={run.id} className={run.id === selectedId ? 'selected' : ''} onClick={() => select(run)}>
                    <td>{(safePage - 1) * pageSize + index + 1}</td>
                    <td className="mr-run-name" title={run.name}>{run.name}</td>
                    <td><span className="mr-chip" style={{ '--cat-color': run.categoryColor }}>{run.categoryLabel}</span></td>
                    <td>{run.task === 'segmentation' ? 'Segm.' : 'Det.'}</td>
                    {METRICS.map((item) => (
                      <td key={item.key} className={item.key === metric ? 'mr-sorted' : ''}>{fmt(run.best[item.key])}</td>
                    ))}
                    <td>{run.bestEpoch}/{run.epochs}</td>
                    <td>
                      {run.review?.exists
                        ? `${run.review.withFalsos} F · ${run.review.withNoVistas} NV`
                        : '—'}
                    </td>
                    <td>{formatDate(run.updatedAt)}</td>
                  </tr>
                ))}
                {!tableRuns.length && (
                  <tr><td colSpan={11} className="mr-muted">No hay entrenamientos con estos filtros.</td></tr>
                )}
              </tbody>
            </table>
            <div className="mr-pager">
              <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>Anterior</button>
              <span>Página {safePage} de {pageCount}</span>
              <button type="button" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}>Siguiente</button>
            </div>
          </div>

          {selected && <RunDetail run={selected} onClose={() => setSelectedId(null)} />}
        </>
      )}
    </section>
  );
}
