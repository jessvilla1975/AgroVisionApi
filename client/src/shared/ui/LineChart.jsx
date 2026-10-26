import './LineChart.css';

const WIDTH = 520;
const HEIGHT = 220;
const PAD = { left: 40, right: 12, top: 14, bottom: 28 };

function range(series, fixedMax) {
  const values = series.flatMap((item) => item.values).filter((value) => value !== null && value !== undefined);
  if (!values.length) return [0, 1];
  if (fixedMax !== undefined) return [0, fixedMax];
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? [min - 0.5, max + 0.5] : [min, max];
}

/**
 * Gráfica de líneas en SVG.
 * series: [{ label, color, values: number[] }], x: number[]
 */
export default function LineChart({ x, series, yMax, marker, title }) {
  const visible = series.filter((item) => item.values?.some((value) => value !== null && value !== undefined));
  if (!x?.length || !visible.length) {
    return <div className="line-chart-empty">Sin datos para graficar.</div>;
  }

  const [low, high] = range(visible, yMax);
  const chartW = WIDTH - PAD.left - PAD.right;
  const chartH = HEIGHT - PAD.top - PAD.bottom;
  const xMin = x[0];
  const xMax = x[x.length - 1] === xMin ? xMin + 1 : x[x.length - 1];
  const sx = (value) => PAD.left + ((value - xMin) / (xMax - xMin)) * chartW;
  const sy = (value) => PAD.top + chartH - ((value - low) / (high - low)) * chartH;
  const ticks = Array.from({ length: 5 }, (_, index) => low + ((high - low) * index) / 4);

  return (
    <figure className="line-chart">
      {title && <figcaption className="line-chart-title">{title}</figcaption>}
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={title}>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={sy(tick)} y2={sy(tick)} className="line-chart-grid" />
            <text x={PAD.left - 6} y={sy(tick) + 3} textAnchor="end" className="line-chart-axis">
              {tick.toFixed(high - low < 2 ? 2 : 1)}
            </text>
          </g>
        ))}
        <text x={PAD.left} y={HEIGHT - 8} className="line-chart-axis">{xMin}</text>
        <text x={WIDTH - PAD.right} y={HEIGHT - 8} textAnchor="end" className="line-chart-axis">{xMax}</text>
        <text x={PAD.left + chartW / 2} y={HEIGHT - 8} textAnchor="middle" className="line-chart-axis">época</text>
        {marker !== undefined && marker !== null && (
          <line x1={sx(marker)} x2={sx(marker)} y1={PAD.top} y2={PAD.top + chartH} className="line-chart-marker" />
        )}
        {visible.map((item) => {
          const points = item.values
            .map((value, index) => (value === null || value === undefined ? null : `${sx(x[index])},${sy(value)}`))
            .filter(Boolean)
            .join(' ');
          return <polyline key={item.label} points={points} fill="none" stroke={item.color} strokeWidth="1.8" />;
        })}
      </svg>
      <div className="line-chart-legend">
        {visible.map((item) => (
          <span key={item.label}><i style={{ background: item.color }} />{item.label}</span>
        ))}
        {marker !== undefined && marker !== null && <span><i className="line-chart-legend-marker" />mejor época</span>}
      </div>
    </figure>
  );
}
