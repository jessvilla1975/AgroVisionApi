import { useEffect, useMemo, useState } from 'react';
import { CONFIDENCE_BUCKETS, loadDashboardSnapshot } from '../api/dashboardApi';
import { getModelRun } from '../../modelResults/api/modelResultsApi';
import './Dashboard.css';

const MODEL_METRICS = [
  { key: 'mAP50', label: 'mAP50' },
  { key: 'precision', label: 'Precisión' },
  { key: 'recall', label: 'Recall' }
];

function percent(value) {
  if (!Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(value >= 0.995 ? 0 : 1)}%`;
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

function Kpi({ label, value, detail }) {
  return (
    <article className="dash-kpi">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

function Donut({ slices, active, onPick, onHover, onLeave }) {
  const total = sum(slices.map((slice) => slice.count));
  if (!total) {
    return <p className="dash-empty">Todavía no hay detecciones para dibujar las clases.</p>;
  }
  const radius = 68;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="dash-donut">
      <svg viewBox="0 0 180 180" role="img" aria-label="Detecciones por clase">
        <g transform="rotate(-90 90 90)">
        <circle cx="90" cy="90" r={radius} className="dash-donut-track" />
        {slices.map((slice) => {
          const length = (slice.count / total) * circumference;
          const dash = `${length} ${circumference - length}`;
          const dashOffset = -offset;
          offset += length;
          const dim = active && active !== slice.name;
          return (
            <circle
              key={slice.name}
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              stroke={slice.color}
              strokeWidth={active === slice.name ? 24 : 18}
              strokeDasharray={dash}
              strokeDashoffset={dashOffset}
              className="dash-donut-slice"
              opacity={dim ? 0.28 : 1}
              onClick={() => onPick(slice.name)}
              onMouseEnter={(event) => onHover(event, slice.name, `${slice.count} detecciones · ${percent(slice.count / total)}`)}
              onMouseMove={(event) => onHover(event, slice.name, `${slice.count} detecciones · ${percent(slice.count / total)}`)}
              onMouseLeave={onLeave}
            />
          );
        })}
        </g>
        <text x="90" y="86" textAnchor="middle" className="dash-donut-value">{total}</text>
        <text x="90" y="104" textAnchor="middle" className="dash-donut-label">hallazgos</text>
      </svg>
      <ul>
        {slices.map((slice) => (
          <li key={slice.name}>
            <button
              type="button"
              className={active === slice.name ? 'is-on' : ''}
              onClick={() => onPick(slice.name)}
            >
              <i style={{ background: slice.color }} />
              <span>{slice.name}</span>
              <b>{slice.count}</b>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Histogram({ buckets, onHover, onLeave }) {
  const max = Math.max(...buckets, 1);
  const total = sum(buckets);
  if (!total) {
    return <p className="dash-empty">Sin confianzas que agrupar.</p>;
  }
  return (
    <div className="dash-bars" role="img" aria-label="Distribución de confianza">
      {CONFIDENCE_BUCKETS.map((bucket, index) => (
        <button
          type="button"
          key={bucket.short}
          className="dash-vbar"
          onMouseEnter={(event) => onHover(event, bucket.label, `${buckets[index]} detecciones`)}
          onMouseMove={(event) => onHover(event, bucket.label, `${buckets[index]} detecciones`)}
          onMouseLeave={onLeave}
        >
          <span className="dash-vbar-value">{buckets[index]}</span>
          <span className="dash-vbar-track">
            <span style={{ height: `${(buckets[index] / max) * 100}%` }} />
          </span>
          <span className="dash-vbar-label">{bucket.short}</span>
        </button>
      ))}
    </div>
  );
}

function ProjectBars({ rows, onPick, onHover, onLeave }) {
  const max = Math.max(...rows.map((row) => row.total), 1);
  if (!rows.length) {
    return <p className="dash-empty">No hay detecciones en los proyectos.</p>;
  }
  return (
    <div className="dash-hbars">
      {rows.map((row) => (
        <button
          type="button"
          key={row.name}
          className="dash-hbar"
          onClick={() => onPick(row.name)}
          onMouseEnter={(event) => onHover(event, row.name, `${row.total} detecciones · confianza ${percent(row.avgConf)}`)}
          onMouseMove={(event) => onHover(event, row.name, `${row.total} detecciones · confianza ${percent(row.avgConf)}`)}
          onMouseLeave={onLeave}
        >
          <span className="dash-hbar-name" title={row.name}>{row.name}</span>
          <span className="dash-hbar-track">
            {row.segments.map((segment) => (
              <span
                key={segment.name}
                style={{ width: `${(segment.count / max) * 100}%`, background: segment.color }}
              />
            ))}
          </span>
          <b>{row.total}</b>
        </button>
      ))}
    </div>
  );
}

function ModelBars({ models, metric, active, onPick, onHover, onLeave }) {
  const scored = models.filter((model) => model.best && Number.isFinite(model.best[metric]));
  if (!scored.length) {
    return <p className="dash-empty">Aún no hay entrenamientos con métricas.</p>;
  }
  const max = Math.max(...scored.map((model) => model.best[metric]), 0.01);
  return (
    <div className="dash-hbars">
      {scored.map((model) => (
        <button
          type="button"
          key={model.id}
          className={`dash-hbar ${active === model.id ? 'is-on' : ''}`}
          onClick={() => onPick(model.id)}
          onMouseEnter={(event) => onHover(event, model.best.name, `${MODEL_METRICS.find((item) => item.key === metric).label} ${model.best[metric].toFixed(3)} · época ${model.best.bestEpoch}`)}
          onMouseMove={(event) => onHover(event, model.best.name, `${MODEL_METRICS.find((item) => item.key === metric).label} ${model.best[metric].toFixed(3)} · época ${model.best.bestEpoch}`)}
          onMouseLeave={onLeave}
        >
          <span className="dash-hbar-name">{model.label}</span>
          <span className="dash-hbar-track">
            <span style={{ width: `${(model.best[metric] / max) * 100}%`, background: model.color }} />
          </span>
          <b>{model.best[metric].toFixed(3)}</b>
        </button>
      ))}
    </div>
  );
}

function TrainingCurve({ run, onHover, onLeave }) {
  const series = run?.series;
  if (!series?.epoch?.length) {
    return <p className="dash-empty">Elige un modelo para ver cómo evolucionó el entrenamiento.</p>;
  }
  const width = 560;
  const height = 210;
  const pad = { left: 36, right: 12, top: 16, bottom: 28 };
  const chartW = width - pad.left - pad.right;
  const chartH = height - pad.top - pad.bottom;
  const x = series.epoch;
  const lines = [
    { key: 'mAP50', label: 'mAP50', color: '#1fbf8b' },
    { key: 'precision', label: 'Precisión', color: '#2563eb' },
    { key: 'recall', label: 'Recall', color: '#f59e0b' }
  ];
  const xMin = x[0];
  const xMax = x[x.length - 1] === xMin ? xMin + 1 : x[x.length - 1];
  const sx = (value) => pad.left + ((value - xMin) / (xMax - xMin)) * chartW;
  const sy = (value) => pad.top + chartH - value * chartH;

  return (
    <div className="dash-curve">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Curva del mejor entrenamiento">
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={sy(tick)} y2={sy(tick)} className="dash-grid" />
            <text x={pad.left - 6} y={sy(tick) + 3} textAnchor="end" className="dash-axis">{tick.toFixed(2)}</text>
          </g>
        ))}
        {lines.map((line) => (
          <polyline
            key={line.key}
            fill="none"
            stroke={line.color}
            strokeWidth="2"
            points={series[line.key].map((value, index) => (
              value === null || value === undefined ? null : `${sx(x[index])},${sy(value)}`
            )).filter(Boolean).join(' ')}
          />
        ))}
        {x.map((epoch, index) => (
          <rect
            key={epoch}
            x={sx(epoch) - (chartW / x.length) / 2}
            y={pad.top}
            width={chartW / x.length}
            height={chartH}
            fill="transparent"
            onMouseEnter={(event) => onHover(event, `Época ${epoch}`, lines.map((line) => `${line.label} ${(series[line.key][index] ?? 0).toFixed(3)}`).join(' · '))}
            onMouseMove={(event) => onHover(event, `Época ${epoch}`, lines.map((line) => `${line.label} ${(series[line.key][index] ?? 0).toFixed(3)}`).join(' · '))}
            onMouseLeave={onLeave}
          />
        ))}
      </svg>
      <div className="dash-legend">
        {lines.map((line) => (
          <span key={line.key}><i style={{ background: line.color }} />{line.label}</span>
        ))}
      </div>
    </div>
  );
}

function classesOf(project, classFilter) {
  const classes = classFilter
    ? project.classes.filter((item) => item.name === classFilter)
    : project.classes;
  return classes;
}

export default function Dashboard({ onNavigate, onProjectSelect }) {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [projectFocus, setProjectFocus] = useState('all');
  const [classFilter, setClassFilter] = useState(null);
  const [metric, setMetric] = useState('mAP50');
  const [categoryId, setCategoryId] = useState(null);
  const [curve, setCurve] = useState(null);
  const [tip, setTip] = useState(null);

  useEffect(() => {
    let alive = true;
    loadDashboardSnapshot()
      .then((data) => {
        if (!alive) return;
        setSnapshot(data);
        const first = data.models.find((model) => model.best);
        setCategoryId(first?.id || null);
      })
      .catch((err) => {
        if (alive) setError(err.message || 'No se pudo cargar el panel.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, []);

  const selectedModel = snapshot?.models.find((model) => model.id === categoryId) || null;

  useEffect(() => {
    if (!selectedModel?.best) {
      setCurve(null);
      return undefined;
    }
    let alive = true;
    getModelRun(selectedModel.best)
      .then((run) => { if (alive) setCurve(run); })
      .catch(() => { if (alive) setCurve(null); });
    return () => { alive = false; };
  }, [selectedModel]);

  const view = useMemo(() => {
    const projects = snapshot?.projects || [];
    const scoped = projectFocus === 'all'
      ? projects
      : projects.filter((project) => project.name === projectFocus);

    const collect = (onlyClass) => {
      const classMap = new Map();
      const confidence = [0, 0, 0, 0];
      let total = 0;
      let confWeighted = 0;
      for (const project of scoped) {
        for (const item of classesOf(project, onlyClass)) {
          total += item.count;
          confWeighted += item.avgConf * item.count;
          item.confidence.forEach((count, index) => { confidence[index] += count; });
          const current = classMap.get(item.name) || { name: item.name, count: 0, color: item.color, confWeighted: 0 };
          current.count += item.count;
          current.confWeighted += item.avgConf * item.count;
          classMap.set(item.name, current);
        }
      }
      const slices = [...classMap.values()]
        .map((item) => ({ ...item, avgConf: item.count ? item.confWeighted / item.count : 0 }))
        .sort((a, b) => b.count - a.count);
      return { total, avgConf: total ? confWeighted / total : 0, slices, confidence };
    };

    const all = collect(null);
    const visible = classFilter ? collect(classFilter) : all;
    const rows = projects
      .map((project) => {
        const segments = classesOf(project, classFilter);
        const count = sum(segments.map((item) => item.count));
        const avgConf = count
          ? sum(segments.map((item) => item.avgConf * item.count)) / count
          : 0;
        return { name: project.name, total: count, avgConf, segments };
      })
      .filter((row) => row.total > 0)
      .sort((a, b) => b.total - a.total);

    return { ...visible, slices: all.slices, rows, projects };
  }, [snapshot, projectFocus, classFilter]);

  function hover(event, title, detail) {
    setTip({ title, detail, x: event.clientX + 14, y: event.clientY + 16 });
  }

  function pickClass(name) {
    setClassFilter((current) => (current === name ? null : name));
  }

  function openProject(name) {
    onProjectSelect?.(name);
    onNavigate?.('proyectos');
  }

  if (loading) {
    return (
      <div className="dashboard-loading">
        <span className="dashboard-spinner" />
        Cargando el panel…
      </div>
    );
  }

  if (error) {
    return <div className="dashboard-loading">{error}</div>;
  }

  const withOrtho = view.projects.filter((project) => project.hasOrtho).length;
  const bestMap = Math.max(...(snapshot.models.map((model) => model.best?.mAP50 ?? -1)));

  return (
    <div className="dashboard" onMouseLeave={() => setTip(null)}>
      <header className="dash-header">
        <div>
          <h2>Panel de campo</h2>
          <p>
            {view.projects.length} proyectos · {withOrtho} con ortomosaico
            {classFilter ? ` · filtrando ${classFilter}` : ''}
          </p>
        </div>
        <button type="button" className="dashboard-new-btn" onClick={() => onNavigate?.('proyectos')}>
          Ir a proyectos
        </button>
      </header>

      <div className="dash-kpis">
        <Kpi label="Detecciones" value={view.total} detail={projectFocus === 'all' ? 'en todos los lotes' : projectFocus} />
        <Kpi label="Confianza media" value={view.total ? percent(view.avgConf) : '—'} detail="de los hallazgos visibles" />
        <Kpi label="Clases" value={view.slices.length} detail={view.slices.map((slice) => slice.name).join(' · ') || 'sin hallazgos'} />
        <Kpi label="Mejor mAP50" value={bestMap >= 0 ? bestMap.toFixed(3) : '—'} detail="entre los modelos entrenados" />
      </div>

      <div className="dash-filters" role="tablist" aria-label="Proyecto">
        <button type="button" className={projectFocus === 'all' ? 'is-on' : ''} onClick={() => setProjectFocus('all')}>
          Todos
        </button>
        {view.projects.map((project) => (
          <button
            type="button"
            key={project.name}
            className={projectFocus === project.name ? 'is-on' : ''}
            onClick={() => setProjectFocus(project.name)}
          >
            {project.name}
          </button>
        ))}
      </div>

      <section className="dash-grid">
        <article className="dash-card">
          <header>
            <h3>Hallazgos por clase</h3>
            <span>Pulsa una clase para filtrar el resto</span>
          </header>
          <Donut slices={view.slices} active={classFilter} onPick={pickClass} onHover={hover} onLeave={() => setTip(null)} />
        </article>
        <article className="dash-card">
          <header>
            <h3>Confianza</h3>
            <span>Cuántos hallazgos caen en cada rango</span>
          </header>
          <Histogram buckets={view.confidence} onHover={hover} onLeave={() => setTip(null)} />
        </article>
      </section>

      <section className="dash-card">
        <header>
          <h3>Detecciones por proyecto</h3>
          {projectFocus !== 'all' ? (
            <button type="button" className="dash-link" onClick={() => openProject(projectFocus)}>Abrir este lote</button>
          ) : (
            <span>Pulsa una barra para quedarte con ese lote</span>
          )}
        </header>
        <ProjectBars
          rows={projectFocus === 'all' ? view.rows : view.rows.filter((row) => row.name === projectFocus)}
          onPick={setProjectFocus}
          onHover={hover}
          onLeave={() => setTip(null)}
        />
      </section>

      <section className="dash-grid">
        <article className="dash-card">
          <header>
            <h3>Mejor modelo por tipo</h3>
            <div className="dash-metrics">
              {MODEL_METRICS.map((item) => (
                <button
                  type="button"
                  key={item.key}
                  className={metric === item.key ? 'is-on' : ''}
                  onClick={() => setMetric(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </header>
          <ModelBars
            models={snapshot.models}
            metric={metric}
            active={categoryId}
            onPick={setCategoryId}
            onHover={hover}
            onLeave={() => setTip(null)}
          />
          <button type="button" className="dash-link" onClick={() => onNavigate?.('resultados_modelos')}>
            Ver entrenamientos
          </button>
        </article>
        <article className="dash-card">
          <header>
            <h3>{selectedModel?.best ? selectedModel.best.name : 'Curva de entrenamiento'}</h3>
            <span>{selectedModel ? `${selectedModel.label} · mejor época ${selectedModel.best?.bestEpoch ?? '—'}` : 'Sin modelo'}</span>
          </header>
          {curve?.name === selectedModel?.best?.name ? (
            <TrainingCurve run={curve} onHover={hover} onLeave={() => setTip(null)} />
          ) : (
            <p className="dash-empty">
              {selectedModel?.best ? 'Cargando la curva…' : 'Aún no hay un entrenamiento para este tipo.'}
            </p>
          )}
        </article>
      </section>

      {tip && (
        <div className="dash-tip" style={{ left: tip.x, top: tip.y }}>
          <strong>{tip.title}</strong>
          <span>{tip.detail}</span>
        </div>
      )}
    </div>
  );
}
