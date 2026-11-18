import { useEffect, useMemo, useRef, useState } from 'react';
import { listModelResults } from '../api/modelResultsApi';
import './TrainingProgressView.css';

const METRICS = [
  { key: 'mAP50', label: 'mAP50', color: '#f59e0b' },
  { key: 'mAP50_95', label: 'mAP50-95', color: '#c084fc' },
  { key: 'precision', label: 'Precisión', color: '#4ade80' },
  { key: 'recall', label: 'Recall', color: '#38bdf8' }
];

const HYPERPARAMETERS = [
  ['imgsz', 'Tamaño'],
  ['batch', 'Batch'],
  ['epochs', 'Épocas'],
  ['patience', 'Paciencia'],
  ['optimizer', 'Optimizador'],
  ['lr0', 'lr0'],
  ['lrf', 'lrf'],
  ['momentum', 'Momentum'],
  ['weight_decay', 'Weight decay'],
  ['warmup_epochs', 'Warmup'],
  ['cos_lr', 'Cosine LR'],
  ['mosaic', 'Mosaic'],
  ['close_mosaic', 'Cerrar mosaic'],
  ['scale', 'Scale'],
  ['translate', 'Translate'],
  ['degrees', 'Rotación'],
  ['hsv_h', 'HSV H'],
  ['hsv_s', 'HSV S'],
  ['hsv_v', 'HSV V'],
  ['fliplr', 'Flip LR'],
  ['flipud', 'Flip UD'],
  ['erasing', 'Erasing']
];

const THESIS = {
  background: '#ffffff',
  text: '#1a1a1a',
  muted: '#4d4d4d',
  header: '#f3f3f3',
  line: '#d0d0d0',
  changed: '#eeeeee',
  up: '#1b5e20',
  down: '#7f1d1d',
  font: 'Georgia, "Times New Roman", serif'
};

const THESIS_SERIES = {
  '#f59e0b': '#111111',
  '#c084fc': '#1f4e79',
  '#4ade80': '#2f6b4f',
  '#38bdf8': '#8c3a3a'
};

export function thesisInk(node) {
  const raw = (node.getAttribute('stroke') || node.getAttribute('fill') || '').trim().toLowerCase();
  return THESIS_SERIES[raw] || null;
}

const CHART_W = 760;
const CHART_H = 260;
const PAD = { left: 46, right: 16, top: 16, bottom: 32 };

function fmt(value) {
  return value === null || value === undefined || Number.isNaN(value) ? '—' : Number(value).toFixed(3);
}

function formatHyper(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (value === true || value === 'true') return 'sí';
  if (value === false || value === 'false') return 'no';
  if (typeof value === 'number') {
    return Number.isInteger(value) ? String(value) : String(Math.round(value * 10000) / 10000);
  }
  return String(value);
}

export function datasetName(run) {
  if (!run.sourceProject) return '—';
  const parts = String(run.sourceProject).split(/[/\\]/).filter(Boolean);
  return parts[parts.length - 1] || '—';
}

export function rowLabel(run, ordered) {
  if (/^[a-z]+_v\d+(?:\.\d+)*$/i.test(run.name)) return run.name;
  const dataset = datasetName(run);
  const stamp = run.name.match(/_(\d{4})$/);
  const clock = stamp ? `${stamp[1].slice(0, 2)}:${stamp[1].slice(2)}` : '';
  const twins = ordered.filter((item) => datasetName(item) === dataset);
  if (dataset !== '—') {
    if (twins.length === 1) return dataset;
    return clock ? `${dataset} ${clock}` : `${dataset} (${twins.indexOf(run) + 1})`;
  }
  return clock || run.name;
}

export function metricValue(run, key, split) {
  const source = split === 'test' ? run.testMetrics : run.best;
  const value = source?.[key];
  return typeof value === 'number' ? value : null;
}

export function delta(current, previous) {
  if (current === null || previous === null || previous === undefined) return null;
  return current - previous;
}

function MetricChart({ runs, series, svgRef, label }) {
  if (!runs.length) return <p className="evo-muted">No hay entrenamientos en esta categoría.</p>;
  const withLegend = series.length > 1;
  const height = withLegend ? 300 : CHART_H;
  const bottom = withLegend ? 62 : PAD.bottom;
  const chartW = CHART_W - PAD.left - PAD.right;
  const chartH = height - PAD.top - bottom;
  const xAt = (index) => (
    runs.length === 1 ? PAD.left + chartW / 2 : PAD.left + (index * chartW) / (runs.length - 1)
  );
  const yAt = (value) => PAD.top + chartH - value * chartH;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <figure className="evo-chart">
      <svg ref={svgRef} viewBox={`0 0 ${CHART_W} ${height}`} role="img" aria-label={label}>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={CHART_W - PAD.right} y1={yAt(tick)} y2={yAt(tick)} className="evo-grid" />
            <text x={PAD.left - 8} y={yAt(tick) + 4} textAnchor="end" className="evo-axis">{tick.toFixed(2)}</text>
          </g>
        ))}
        {series.map((item) => {
          const segments = [];
          let current = [];
          runs.forEach((run, index) => {
            const value = metricValue(run, item.key, 'val');
            if (value === null) {
              if (current.length) segments.push(current);
              current = [];
              return;
            }
            current.push(`${xAt(index)},${yAt(value)}`);
          });
          if (current.length) segments.push(current);
          return (
            <g key={item.key}>
              {segments.map((points) => (
                <polyline key={points[0]} points={points.join(' ')} fill="none" stroke={item.color} strokeWidth="2.2" />
              ))}
              {runs.map((run, index) => {
                const value = metricValue(run, item.key, 'val');
                if (value === null) return null;
                return (
                  <circle key={run.id} cx={xAt(index)} cy={yAt(value)} r="3.2" fill={item.color}>
                    <title>{`${rowLabel(run, runs)} ${item.label}: ${fmt(value)}`}</title>
                  </circle>
                );
              })}
            </g>
          );
        })}
        {runs.map((run, index) => (
          <text key={run.id} x={xAt(index)} y={PAD.top + chartH + 18} textAnchor="middle" className="evo-axis">
            {index + 1}
          </text>
        ))}
        {withLegend && series.map((item, index) => {
          const x = PAD.left + (index * chartW) / series.length;
          return (
            <g key={`legend-${item.key}`}>
              <line x1={x} x2={x + 16} y1={height - 16} y2={height - 16} stroke={item.color} strokeWidth="2.2" />
              <text x={x + 22} y={height - 12} className="evo-axis">{item.label}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

function Delta({ value }) {
  if (value === null || Math.abs(value) < 0.0005) return null;
  const up = value > 0;
  return <small className={up ? 'evo-up' : 'evo-down'}>{up ? '+' : ''}{value.toFixed(3)}</small>;
}

function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

function DownloadButton({ label, onClick, disabled }) {
  return (
    <button type="button" className="evo-download" title={label} aria-label={label} onClick={onClick} disabled={disabled}>
      <DownloadIcon />
    </button>
  );
}

function styledChartClone(svg) {
  const clone = svg.cloneNode(true);
  const live = [svg, ...svg.querySelectorAll('*')];
  const copy = [clone, ...clone.querySelectorAll('*')];
  live.forEach((node, index) => {
    const style = getComputedStyle(node);
    const target = copy[index];
    if (node.tagName === 'line') {
      const ink = thesisInk(node);
      target.setAttribute('stroke', ink || THESIS.line);
      if (ink) target.setAttribute('stroke-width', '3.5');
    }
    if (node.tagName === 'polyline' || node.tagName === 'circle') {
      const ink = thesisInk(node) || THESIS.text;
      if (node.tagName === 'polyline') target.setAttribute('stroke', ink);
      if (node.tagName === 'circle') target.setAttribute('fill', ink);
    }
    if (node.tagName === 'text') {
      target.setAttribute('fill', THESIS.text);
      target.setAttribute('font-size', style.fontSize);
      target.setAttribute('font-family', THESIS.font);
    }
  });
  const box = svg.viewBox?.baseVal;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(box?.width || CHART_W));
  clone.setAttribute('height', String(box?.height || CHART_H));
  return clone;
}

function loadSvg(svg) {
  const xml = new XMLSerializer().serializeToString(styledChartClone(svg));
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo dibujar la gráfica.'));
    };
    image.src = url;
  });
}

function paintTable(ctx, x, y, width, caption, headers, rows, colors) {
  ctx.fillStyle = colors.text;
  ctx.font = `600 14px ${THESIS.font}`;
  ctx.fillText(caption, x, y + 16);
  const top = y + 26;
  const nameW = 200;
  const colW = (width - nameW) / (headers.length - 1);
  const headerH = 28;
  const rowH = 36;
  ctx.fillStyle = colors.header;
  ctx.fillRect(x, top, width, headerH);
  ctx.fillStyle = colors.text;
  ctx.font = `600 12px ${THESIS.font}`;
  headers.forEach((header, index) => {
    const left = index === 0 ? x + 8 : x + nameW + (index - 1) * colW + 8;
    ctx.fillText(header, left, top + 18);
  });
  rows.forEach((row, rowIndex) => {
    const rowTop = top + headerH + rowIndex * rowH;
    ctx.fillStyle = colors.background;
    ctx.fillRect(x, rowTop, width, rowH);
    ctx.strokeStyle = colors.line;
    ctx.strokeRect(x, rowTop, width, rowH);
    row.cells.forEach((cell, index) => {
      const left = index === 0 ? x : x + nameW + (index - 1) * colW;
      const cellW = index === 0 ? nameW : colW;
      if (row.changed?.[index]) {
        ctx.fillStyle = colors.changed;
        ctx.fillRect(left, rowTop, cellW, rowH);
      }
      ctx.fillStyle = colors.text;
      ctx.font = index === 0 ? `600 12px ${THESIS.font}` : `12px ${THESIS.font}`;
      ctx.fillText(cell, left + 8, rowTop + 15);
      const change = row.deltas?.[index];
      if (typeof change === 'number' && Math.abs(change) >= 0.0005) {
        ctx.fillStyle = change > 0 ? colors.up : colors.down;
        ctx.font = `11px ${THESIS.font}`;
        ctx.fillText(`${change > 0 ? '+' : ''}${change.toFixed(3)}`, left + 8, rowTop + 29);
      }
    });
  });
  return top + headerH + rows.length * rowH + 16;
}

function savePng(canvas, filename) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('No se pudo crear la imagen.'));
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      resolve();
    }, 'image/png');
  });
}

async function downloadChartImage({ svg, title, filename, colors }) {
  const image = await loadSvg(svg);
  const box = svg.viewBox?.baseVal;
  const vbW = box?.width || CHART_W;
  const vbH = box?.height || CHART_H;
  const width = 980;
  const chartH = Math.round(vbH * ((width - 48) / vbW));
  const height = 56 + chartH + 20;
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = colors.text;
  ctx.font = `600 16px ${THESIS.font}`;
  ctx.fillText(title, 24, 32);
  ctx.drawImage(image, 24, 48, width - 48, chartH);
  await savePng(canvas, filename);
}

async function downloadTableImage({ caption, headers, rows, filename, colors, colWidth }) {
  const nameW = 220;
  const width = nameW + colWidth * (headers.length - 1) + 48;
  const height = 24 + 26 + 28 + 36 * Math.max(rows.length, 1) + 28;
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, width, height);
  paintTable(ctx, 24, 12, width - 48, caption, headers, rows, colors);
  await savePng(canvas, filename);
}

export default function TrainingProgressView() {
  const [categories, setCategories] = useState([]);
  const [runs, setRuns] = useState([]);
  const [category, setCategory] = useState('weeds');
  const [task, setTask] = useState('detection');
  const [metric, setMetric] = useState('mAP50');
  const [balanceKeys, setBalanceKeys] = useState(() => METRICS.map((item) => item.key));
  const [count, setCount] = useState(12);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState('');
  const chartRef = useRef(null);
  const balanceRef = useRef(null);

  useEffect(() => {
    listModelResults()
      .then((data) => {
        setCategories(data.categories || []);
        setRuns(data.runs || []);
        const available = new Set((data.runs || []).map((run) => run.category));
        if (!available.has('weeds')) {
          const first = (data.categories || []).find((item) => available.has(item.id));
          if (first) setCategory(first.id);
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const tasks = useMemo(() => {
    const present = new Set(runs.filter((run) => run.category === category).map((run) => run.task));
    return ['detection', 'segmentation'].filter((item) => present.has(item));
  }, [runs, category]);

  useEffect(() => {
    if (tasks.length && !tasks.includes(task)) setTask(tasks[0]);
  }, [tasks, task]);

  const ordered = useMemo(() => (
    runs
      .filter((run) => run.category === category && run.task === task)
      .sort((a, b) => new Date(a.updatedAt) - new Date(b.updatedAt) || a.name.localeCompare(b.name))
  ), [runs, category, task]);

  const shown = useMemo(() => {
    const limit = Math.min(Math.max(1, Number(count) || 1), ordered.length || 1);
    const ranked = [...ordered].sort((a, b) => (
      (metricValue(b, metric, 'val') ?? -1) - (metricValue(a, metric, 'val') ?? -1)
    ));
    const keep = new Set(ranked.slice(0, limit).map((run) => run.id));
    return ordered.filter((run) => keep.has(run.id));
  }, [ordered, count, metric]);

  const first = shown[0];
  const last = shown[shown.length - 1];
  const metricLabel = METRICS.find((item) => item.key === metric).label;
  const balanceSeries = METRICS.filter((item) => balanceKeys.includes(item.key));

  function toggleBalance(key) {
    setBalanceKeys((current) => {
      if (current.includes(key)) {
        return current.length === 1 ? current : current.filter((item) => item !== key);
      }
      return METRICS.map((item) => item.key).filter((item) => current.includes(item) || item === key);
    });
  }

  function metricRows() {
    return shown.map((run, index) => {
      const previous = shown[index - 1];
      return {
        cells: [rowLabel(run, shown), ...METRICS.map((item) => fmt(metricValue(run, item.key, 'val')))],
        deltas: [null, ...METRICS.map((item) => (
          previous ? delta(metricValue(run, item.key, 'val'), metricValue(previous, item.key, 'val')) : null
        ))]
      };
    });
  }

  function hyperRows() {
    return shown.map((run, index) => {
      const previous = shown[index - 1]?.hyperparameters || {};
      const current = run.hyperparameters || {};
      return {
        cells: [rowLabel(run, shown), ...HYPERPARAMETERS.map(([key]) => formatHyper(current[key]))],
        changed: [false, ...HYPERPARAMETERS.map(([key]) => (
          index > 0 && String(current[key] ?? '') !== String(previous[key] ?? '')
        ))]
      };
    });
  }

  async function runDownload(key, action) {
    if (!shown.length || saving) return;
    setSaving(key);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving('');
    }
  }

  function downloadChart() {
    const chart = chartRef.current?.closest('.evo-chart');
    if (!chart) return;
    runDownload('chart', () => downloadChartImage({
      svg: chartRef.current,
      title: `${metricLabel} de validación`,
      filename: `evolucion-${category}-${metric}-grafica.png`,
      colors: THESIS
    }));
  }

  function downloadBalance() {
    const chart = balanceRef.current?.closest('.evo-chart');
    if (!chart) return;
    runDownload('balance', () => downloadChartImage({
      svg: balanceRef.current,
      title: 'Métricas de validación juntas',
      filename: `evolucion-${category}-balance.png`,
      colors: THESIS
    }));
  }

  function downloadMetrics() {
    const panel = document.querySelector('[data-evo-panel="metricas"]');
    if (!panel) return;
    runDownload('metricas', () => downloadTableImage({
      caption: 'Métricas del mejor peso de cada corrida',
      headers: ['Corrida', ...METRICS.map((item) => `Val ${item.label}`)],
      rows: metricRows(),
      filename: `evolucion-${category}-metricas.png`,
      colors: THESIS,
      colWidth: 120
    }));
  }

  function downloadHyper() {
    const panel = document.querySelector('[data-evo-panel="hiperparametros"]');
    if (!panel) return;
    runDownload('hiperparametros', () => downloadTableImage({
      caption: 'Hiperparámetros',
      headers: ['Corrida', ...HYPERPARAMETERS.map(([, label]) => label)],
      rows: hyperRows(),
      filename: `evolucion-${category}-hiperparametros.png`,
      colors: THESIS,
      colWidth: 104
    }));
  }

  return (
    <section className="evo-screen">
      <header className="evo-header">
        <div>
          <h2>Evolución de modelos</h2>
          <p className="evo-muted">
            Cada fila es un entrenamiento. El número pequeño es el cambio frente a la corrida anterior y la celda resaltada es el hiperparámetro que se modificó.
          </p>
        </div>
        <div className="evo-controls">
          <label>
            Categoría
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              {categories.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </label>
          {tasks.length > 1 && (
            <label>
              Tarea
              <select value={task} onChange={(event) => setTask(event.target.value)}>
                {tasks.map((item) => (
                  <option key={item} value={item}>{item === 'segmentation' ? 'Segmentación' : 'Detección'}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            Cantidad
            <input
              type="number"
              min="1"
              max={Math.max(ordered.length, 1)}
              value={count}
              aria-label="Cantidad de mejores modelos"
              onChange={(event) => setCount(event.target.value === '' ? '' : Math.max(1, Number(event.target.value)))}
            />
          </label>
          <div className="evo-metrics" role="group" aria-label="Métrica de la gráfica">
            {METRICS.map((item) => (
              <button
                key={item.key}
                type="button"
                className={metric === item.key ? 'active' : ''}
                onClick={() => setMetric(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {error && <div className="evo-error">{error}</div>}
      {loading && <p className="evo-muted">Cargando entrenamientos…</p>}

      {!loading && ordered.length > 0 && (
        <p className="evo-summary">
          {shown.length === ordered.length
            ? `${ordered.length} corridas.`
            : `${shown.length} mejores de ${ordered.length} corridas, por ${metricLabel} de validación.`}
          {' '}{metricLabel} pasó de {fmt(metricValue(first, metric, 'val'))} a {fmt(metricValue(last, metric, 'val'))}, de la más antigua a la más reciente.
        </p>
      )}

      {!loading && shown.length > 0 && (
        <div className="evo-charts">
          <div className="evo-panel">
            <div className="evo-block-head">
              <p>{metricLabel} de validación. El número del eje es la fila de la tabla, de la más antigua a la más reciente.</p>
              <DownloadButton label="Descargar gráfica" onClick={downloadChart} disabled={Boolean(saving)} />
            </div>
            <MetricChart
              runs={shown}
              series={METRICS.filter((item) => item.key === metric)}
              svgRef={chartRef}
              label={`${metricLabel} de validación por corrida`}
            />
          </div>
          <div className="evo-panel">
            <div className="evo-block-head">
              <p>Comparación de validación. Activa las métricas que quieras ver juntas.</p>
              <DownloadButton label="Descargar gráfica comparada" onClick={downloadBalance} disabled={Boolean(saving)} />
            </div>
            <div className="evo-metrics" role="group" aria-label="Métricas de la gráfica comparada">
              {METRICS.map((item) => {
                const active = balanceKeys.includes(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={active ? 'active' : ''}
                    style={{ '--evo-swatch': item.color }}
                    aria-pressed={active}
                    onClick={() => toggleBalance(item.key)}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <MetricChart
              runs={shown}
              series={balanceSeries}
              svgRef={balanceRef}
              label={balanceSeries.map((item) => item.label).join(', ')}
            />
          </div>
        </div>
      )}
      {!loading && shown.length === 0 && (
        <MetricChart runs={shown} series={METRICS.filter((item) => item.key === metric)} svgRef={chartRef} label="Validación por corrida" />
      )}

      <div className="evo-panel" data-evo-panel="metricas">
        <div className="evo-block-head">
          <p>Métricas del mejor peso de cada corrida</p>
          <DownloadButton label="Descargar tabla de métricas" onClick={downloadMetrics} disabled={!shown.length || Boolean(saving)} />
        </div>
        <div className="evo-scroll">
        <table className="evo-table">
          <thead>
            <tr>
              <th>Corrida</th>
              {METRICS.map((item) => <th key={item.key}>Val {item.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {shown.map((run, index) => {
              const previous = shown[index - 1];
              return (
                <tr key={run.id}>
                  <th scope="row" title={run.name}>{index + 1}. {rowLabel(run, shown)}</th>
                  {METRICS.map((item) => {
                    const value = metricValue(run, item.key, 'val');
                    const change = previous ? delta(value, metricValue(previous, item.key, 'val')) : null;
                    return <td key={item.key}>{fmt(value)}<Delta value={change} /></td>;
                  })}
                </tr>
              );
            })}
            {!loading && ordered.length === 0 && (
              <tr><td colSpan={5}>Esta categoría todavía no tiene entrenamientos.</td></tr>
            )}
          </tbody>
        </table>
        </div>
      </div>

      <div className="evo-panel" data-evo-panel="hiperparametros">
        <div className="evo-block-head">
          <p>Hiperparámetros. La celda resaltada cambió respecto a la corrida anterior.</p>
          <DownloadButton label="Descargar tabla de hiperparámetros" onClick={downloadHyper} disabled={!shown.length || Boolean(saving)} />
        </div>
        <div className="evo-scroll">
        <table className="evo-table evo-table--hyper">
          <thead>
            <tr>
              <th>Corrida</th>
              {HYPERPARAMETERS.map(([key, label]) => <th key={key}>{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {shown.map((run, index) => {
              const previous = shown[index - 1]?.hyperparameters || {};
              const current = run.hyperparameters || {};
              return (
                <tr key={run.id}>
                  <th scope="row" title={run.name}>{index + 1}. {rowLabel(run, shown)}</th>
                  {HYPERPARAMETERS.map(([key]) => {
                    const value = current[key];
                    const before = previous[key];
                    const modified = index > 0 && String(value ?? '') !== String(before ?? '');
                    return (
                      <td key={key} className={modified ? 'evo-changed' : ''} title={modified ? `Antes: ${formatHyper(before)}` : undefined}>
                        {formatHyper(value)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>
    </section>
  );
}
