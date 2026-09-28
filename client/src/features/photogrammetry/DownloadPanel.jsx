import { projectDownloadUrl } from '../projects/api/projectApi';
import './DownloadPanel.css';

export default function DownloadPanel({ project, status }) {
  const downloads = [
    { label: 'Ortomosaico (.tif)', endpoint: 'orthophoto', icon: '🗺️' },
    { label: 'Reporte PDF', endpoint: 'report', icon: '📄' },
    { label: 'DSM - Modelo Superficie', endpoint: 'dsm', icon: '🏔️' },
    { label: 'DTM - Modelo Terreno', endpoint: 'dtm', icon: '⛰️' },
  ];

  return (
    <div className="download-panel">
      <label className="section-label">Descargas</label>
      <div className="download-list">
        {downloads.map(d => (
          <a
            key={d.endpoint}
            href={projectDownloadUrl(project, d.endpoint)}
            className="download-item"
            download
          >
            <span className="dl-icon">{d.icon}</span>
            <span className="dl-label">{d.label}</span>
            <svg className="dl-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/>
              <line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
          </a>
        ))}
      </div>
    </div>
  );
}
