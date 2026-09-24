import { useState, useEffect } from 'react';
import './Dashboard.css';

const API = 'http://localhost:4000/api';

/* ── KPI Card ── */
function KpiCard({ icon, value, label, color, sub }) {
  return (
    <div className={`kpi-card kpi-card--${color}`}>
      <span className="material-icons kpi-icon">{icon}</span>
      <div className="kpi-body">
        <span className="kpi-value">{value}</span>
        <span className="kpi-label">{label}</span>
        {sub && <span className="kpi-sub">{sub}</span>}
      </div>
    </div>
  );
}

/* ── Bar Chart (SVG) ── */
function BarChart({ data }) {
  if (data.length === 0) {
    return (
      <div className="dashboard-chart-empty">
        Ejecuta detecciones en tus proyectos para ver la comparativa aquí.
      </div>
    );
  }

  const svgW = 520;
  const svgH = 200;
  const padL = 36; const padR = 12; const padT = 24; const padB = 44;
  const chartW = svgW - padL - padR;
  const chartH = svgH - padT - padB;
  const maxVal = Math.max(...data.map(d => d.count), 1);
  const gap = chartW / data.length;
  const barW = Math.max(12, Math.min(44, gap - 10));

  const gridCount = 4;
  const grids = Array.from({ length: gridCount + 1 }, (_, i) => Math.round((i / gridCount) * maxVal));

  return (
    <svg
      viewBox={`0 0 ${svgW} ${svgH}`}
      className="dashboard-barchart-svg"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a78bfa" />
          <stop offset="100%" stopColor="#4f8cff" stopOpacity="0.7" />
        </linearGradient>
        <linearGradient id="barGradHover" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c4b5fd" />
          <stop offset="100%" stopColor="#6ba3ff" />
        </linearGradient>
      </defs>

      {/* Grid lines */}
      {grids.map((v, i) => {
        const y = padT + chartH - (v / maxVal) * chartH;
        return (
          <g key={i}>
            <line x1={padL} y1={y} x2={svgW - padR} y2={y}
              stroke="rgba(255,255,255,0.06)" strokeWidth="1" strokeDasharray="4 3" />
            <text x={padL - 5} y={y + 4} textAnchor="end"
              fontSize="9" fill="rgba(255,255,255,0.28)" fontFamily="'Cascadia Code','Consolas',monospace">
              {v}
            </text>
          </g>
        );
      })}

      {/* X axis line */}
      <line x1={padL} y1={padT + chartH} x2={svgW - padR} y2={padT + chartH}
        stroke="rgba(255,255,255,0.10)" strokeWidth="1" />

      {/* Bars */}
      {data.map((d, i) => {
        const barH = Math.max(2, (d.count / maxVal) * chartH);
        const x = padL + i * gap + (gap - barW) / 2;
        const y = padT + chartH - barH;
        const cx = padL + i * gap + gap / 2;
        const shortName = d.name.length > 12 ? d.name.slice(0, 11) + '…' : d.name;

        return (
          <g key={d.name}>
            <rect x={x} y={y} width={barW} height={barH} rx="3"
              fill="url(#barGrad)" opacity="0.85" />
            {/* Value on top */}
            <text x={cx} y={y - 5} textAnchor="middle"
              fontSize="10" fontWeight="700" fill="rgba(255,255,255,0.75)"
              fontFamily="'Segoe UI',system-ui,sans-serif">
              {d.count}
            </text>
            {/* Project name */}
            <text x={cx} y={svgH - padB + 15} textAnchor="middle"
              fontSize="9" fill="rgba(255,255,255,0.38)"
              fontFamily="'Segoe UI',system-ui,sans-serif">
              {shortName}
            </text>
            {/* Avg conf below name */}
            {d.avgConf > 0 && (
              <text x={cx} y={svgH - padB + 27} textAnchor="middle"
                fontSize="8" fill="rgba(167,139,250,0.55)"
                fontFamily="'Cascadia Code','Consolas',monospace">
                {(d.avgConf * 100).toFixed(0)}%
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/* ── Project row in the table ── */
function ProjectRow({ project, detStats, onSelect }) {
  const hasDetections = (detStats?.total || 0) > 0;
  const stages = [
    { label: 'Ortomosaico', active: project.hasOrtho, color: '#34d399' },
    { label: 'Teselas', active: project.hasPolygons, color: '#a78bfa' },
    { label: 'Detecciones', active: hasDetections, color: '#fbbf24' },
  ];

  const completedStages = stages.filter(s => s.active).length;
  const pct = Math.round((completedStages / stages.length) * 100);

  return (
    <div className="proj-row" onClick={() => onSelect?.(project.name)}>
      <div className="proj-row-left">
        <span className="proj-row-name">{project.name}</span>
        <div className="proj-row-bar">
          <div className="proj-row-bar-fill" style={{ width: `${pct}%` }} />
        </div>
        <span className="proj-row-pct">{pct}%</span>
      </div>
      <div className="proj-row-stages">
        {stages.map(s => (
          <span
            key={s.label}
            className={`proj-stage ${s.active ? 'active' : ''}`}
            style={s.active ? { background: `${s.color}22`, borderColor: `${s.color}66`, color: s.color } : {}}
          >
            {s.label}
          </span>
        ))}
      </div>
      {hasDetections && (
        <div className="proj-row-det">
          <span className="proj-det-count">{detStats.total}</span>
          <span className="proj-det-conf">{(detStats.avgConf * 100).toFixed(0)}% conf.</span>
        </div>
      )}
    </div>
  );
}

/* ── Pipeline funnel step ── */
function FunnelStep({ icon, label, count, total, color }) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <div className="funnel-step">
      <span className="material-icons funnel-icon" style={{ color }}>{icon}</span>
      <div className="funnel-count" style={{ color }}>{count}</div>
      <div className="funnel-label">{label}</div>
      <div className="funnel-bar">
        <div className="funnel-bar-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
      <div className="funnel-pct" style={{ color }}>{pct}%</div>
    </div>
  );
}

/* ── Main Dashboard ── */
export default function Dashboard({ onNavigate, onProjectSelect }) {
  const [projects, setProjects] = useState([]);
  const [detStats, setDetStats] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadAll() {
      setLoading(true);
      try {
        const projs = await fetch(`${API}/projects`).then(r => r.json()).catch(() => []);
        setProjects(projs);

        const detResults = await Promise.all(
          projs.map(p =>
            fetch(`${API}/projects/${p.name}/detection/model`)
              .then(r => r.json())
              .then(d => ({ name: p.name, data: d }))
              .catch(() => ({ name: p.name, data: { total_detections: 0, detections: [] } }))
          )
        );

        const map = {};
        for (const { name, data } of detResults) {
          const dets = data.detections || [];
          const avgConf = dets.length > 0
            ? dets.reduce((s, d) => s + d.confidence, 0) / dets.length
            : 0;
          map[name] = { total: data.total_detections || 0, avgConf };
        }
        setDetStats(map);
      } catch { /* ignore */ }
      setLoading(false);
    }
    loadAll();
  }, []);

  const total        = projects.length;
  const withOrtho    = projects.filter(p => p.hasOrtho).length;
  const withPolygons = projects.filter(p => p.hasPolygons).length;
  const withDet      = Object.values(detStats).filter(s => s.total > 0).length;
  const totalDetections = Object.values(detStats).reduce((s, d) => s + d.total, 0);
  const avgConfAll   = (() => {
    const vals = Object.values(detStats).filter(s => s.total > 0 && s.avgConf > 0);
    if (!vals.length) return null;
    return vals.reduce((s, d) => s + d.avgConf, 0) / vals.length;
  })();

  const chartData = projects
    .map(p => ({ name: p.name, count: detStats[p.name]?.total || 0, avgConf: detStats[p.name]?.avgConf || 0 }))
    .filter(p => p.count > 0)
    .sort((a, b) => b.count - a.count);

  if (loading) {
    return (
      <div className="dashboard-loading">
        <span className="dashboard-spinner" />
        Cargando datos...
      </div>
    );
  }

  return (
    <div className="dashboard">

      {/* ── Header ── */}
      <div className="dashboard-header">
        <div>
          <h2 className="dashboard-title">AgroVisionOrto</h2>
          <p className="dashboard-subtitle">Resumen general del sistema</p>
        </div>
        <button className="dashboard-new-btn" onClick={() => onNavigate?.('proyectos')}>
          <span className="material-icons" style={{ fontSize: 16, verticalAlign: 'middle', marginRight: 4 }}>folder_open</span>
          Ir a proyectos
        </button>
      </div>

      {/* ── KPI row ── */}
      <div className="dashboard-kpis">
        <KpiCard icon="folder_open"     value={total}       label="Proyectos"           color="primary"  sub={total === 0 ? 'Crea el primero' : null} />
        <KpiCard icon="satellite_alt"   value={withOrtho}   label="Con ortomosaico"     color="success"  sub={total > 0 ? `${Math.round((withOrtho/total)*100)}% del total` : null} />
        <KpiCard icon="track_changes" value={totalDetections} label="Detecciones IA" color="accent" sub={withDet > 0 ? `en ${withDet} proyecto${withDet > 1 ? 's' : ''}` : 'Sin detecciones aún'} />
        <KpiCard icon="track_changes"   value={avgConfAll ? `${(avgConfAll*100).toFixed(1)}%` : '—'} label="Confianza promedio" color="warning" sub="en detecciones" />
      </div>

      {/* ── Main two columns ── */}
      <div className="dashboard-main">

        {/* LEFT — project table */}
        <div className="dashboard-projects">
          <div className="dashboard-section-header">
            <h3>Estado de proyectos</h3>
            <span className="dashboard-section-sub">{total} proyectos</span>
          </div>
          {total === 0 ? (
            <div className="dashboard-empty">
              No hay proyectos aún.
              <button onClick={() => onNavigate?.('proyectos')}>Crear proyecto</button>
            </div>
          ) : (
            <div className="proj-list">
              {projects.map(p => (
                <ProjectRow
                  key={p.name}
                  project={p}
                  detStats={detStats[p.name]}
                  onSelect={(name) => { onProjectSelect?.(name); onNavigate?.('proyectos'); }}
                />
              ))}
            </div>
          )}
        </div>

        {/* RIGHT — bar chart */}
        <div className="dashboard-chart-panel">
          <div className="dashboard-section-header">
            <h3>Detecciones por proyecto</h3>
            <span className="dashboard-section-sub">{totalDetections} total</span>
          </div>
          <BarChart data={chartData} />
        </div>

      </div>

      {/* ── Pipeline funnel ── */}
      <div className="dashboard-funnel-wrap">
        <div className="dashboard-section-header">
          <h3>Avance del pipeline</h3>
          <span className="dashboard-section-sub">de {total} proyectos</span>
        </div>
        <div className="dashboard-funnel">
          <FunnelStep icon="map" label="Ortomosaico cargado" count={withOrtho} total={total} color="#34d399" />
          <div className="funnel-arrow"><span className="material-icons">arrow_forward</span></div>
          <FunnelStep icon="hexagon" label="Teselas listas" count={withPolygons} total={total} color="#a78bfa" />
          <div className="funnel-arrow"><span className="material-icons">arrow_forward</span></div>
          <FunnelStep icon="search"            label="Detecciones IA" count={withDet}      total={total} color="#fbbf24" />
        </div>
      </div>

    </div>
  );
}
