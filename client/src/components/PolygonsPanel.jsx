import { useState, useEffect } from 'react';
import './PolygonsPanel.css';

const API = 'http://localhost:4000/api';

const TILE_SIZES = [
  { value: 512, label: '512×512' },
  { value: 640, label: '640×640' },
  { value: 1024, label: '1024×1024' },
  { value: 2048, label: '2048×2048 (recomendado)' },
  { value: 4096, label: '4096×4096 (máxima calidad)' },
];

const TILE_FORMATS = [
  { value: 'png', label: 'PNG sin pérdida' },
  { value: 'jpeg', label: 'JPEG calidad máxima' },
];

export default function PolygonsPanel({ project, onImageClick, refreshTrigger }) {
  const [tiles, setTiles] = useState([]);
  const [tileSize, setTileSize] = useState(2048);
  const [tileFormat, setTileFormat] = useState('png');
  const [splitting, setSplitting] = useState(false);

  useEffect(() => {
    if (!project) return;
    fetch(`${API}/projects/${project}/poligonos`)
      .then(r => r.json())
      .then(setTiles)
      .catch(() => setTiles([]));
  }, [project, refreshTrigger]);

  async function handleSplit() {
    setSplitting(true);
    try {
      const r = await fetch(`${API}/projects/${project}/split`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tileSize, tileFormat })
      });
      const data = await r.json();
      if (data.tiles) setTiles(data.tiles);
    } catch { /* ignore */ }
    setSplitting(false);
  }

  const totalMB = tiles.reduce((s, t) => s + parseFloat(t.sizeMB), 0).toFixed(1);

  return (
    <div className="polygons-panel">
      <div className="polygons-controls">
        <div className="tile-size-selector">
          <label>Tamaño de tile:</label>
          <select value={tileSize} onChange={e => setTileSize(Number(e.target.value))}>
            {TILE_SIZES.map(s => (
              <option key={s.value} value={s.value}>{s.label} px</option>
            ))}
          </select>
        </div>
        <div className="tile-size-selector">
          <label>Formato:</label>
          <select value={tileFormat} onChange={e => setTileFormat(e.target.value)}>
            {TILE_FORMATS.map(f => (
              <option key={f.value} value={f.value}>{f.label}</option>
            ))}
          </select>
        </div>
        <button
          className={`split-btn ${splitting ? 'splitting' : ''}`}
          onClick={handleSplit}
          disabled={splitting}
        >
          {splitting ? 'Dividiendo...' : tiles.length > 0 ? 'Regenerar Polígonos' : 'Generar Polígonos'}
        </button>
      </div>

      {tiles.length > 0 && (
        <>
          <div className="polygons-summary">
            <span className="poly-count">{tiles.length}</span>
            <span className="poly-label">polígonos</span>
            <span className="poly-sep">&middot;</span>
            <span className="poly-total">{totalMB} MB total</span>
            <span className="poly-sep">&middot;</span>
            <span className="poly-total">Listos para Roboflow</span>
          </div>

          <div className="polygons-grid">
            {tiles.map(tile => {
              const src = `${API}/projects/${project}/poligonos/${encodeURIComponent(tile.name)}`;
              return (
                <div key={tile.name} className="polygon-card" title={tile.name}>
                  <div
                    className="polygon-thumb"
                    onClick={() => onImageClick?.(src, tile.name)}
                  >
                    <img src={src} alt={tile.name} loading="lazy" />
                    <div className="polygon-hover-overlay">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M15 3h6v6"/><path d="M10 14L21 3"/><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/>
                      </svg>
                      <span className="polygon-hover-name">{tile.name}</span>
                    </div>
                  </div>
                  <div className="polygon-info">
                    <span className="polygon-size">{tile.sizeMB} MB</span>
                    <a
                      href={`${src}/download`}
                      className="polygon-dl"
                      download
                      onClick={e => e.stopPropagation()}
                      title="Descargar"
                    >
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
                        <polyline points="7 10 12 15 17 10"/>
                        <line x1="12" y1="15" x2="12" y2="3"/>
                      </svg>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
