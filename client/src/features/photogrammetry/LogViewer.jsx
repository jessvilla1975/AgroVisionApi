import { useEffect, useRef } from 'react';
import './LogViewer.css';

export default function LogViewer({ logs }) {
  const containerRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [logs]);

  return (
    <div className="log-viewer" ref={containerRef}>
      {logs.length === 0 ? (
        <span className="log-empty">Los logs del proceso aparecerán aquí...</span>
      ) : (
        logs.map((line, i) => (
          <pre key={i} className={`log-line ${getLineClass(line)}`}>{line}</pre>
        ))
      )}
    </div>
  );
}

function getLineClass(line) {
  if (line.includes('ERROR') || line.includes('error')) return 'log-error';
  if (line.includes('WARNING') || line.includes('warning')) return 'log-warn';
  if (line.includes('---')) return 'log-status';
  if (line.startsWith('>')) return 'log-cmd';
  if (/\b(success|completado|done|ok)\b/i.test(line)) return 'log-success';
  if (line.includes('INFO') || line.includes('info')) return 'log-info';
  return '';
}
