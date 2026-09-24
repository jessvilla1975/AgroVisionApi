import './StatsGallery.css';

const API = 'http://localhost:4000/api';

export default function StatsGallery({ project, files, stats, onImageClick }) {
  const images = files.filter(f => /\.(png|jpg|jpeg)$/i.test(f) && !f.endsWith('.aux.xml'));

  return (
    <div className="stats-gallery">
      {stats && (
        <div className="stats-summary">
          <div className="stat-card">
            <span className="stat-value">{stats.reconstruction_statistics?.reconstructed_shots_count ?? '—'}</span>
            <span className="stat-label">Fotos reconstruidas</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{stats.reconstruction_statistics?.reconstructed_points_count?.toLocaleString() ?? '—'}</span>
            <span className="stat-label">Puntos 3D</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{stats.processing_statistics?.area ? `${(stats.processing_statistics.area / 10000).toFixed(2)} ha` : '—'}</span>
            <span className="stat-label">Área cubierta</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">
              {stats.processing_statistics?.steps_times?.['Total Time']
                ? `${(stats.processing_statistics.steps_times['Total Time'] / 60).toFixed(1)} min`
                : '—'}
            </span>
            <span className="stat-label">Tiempo total</span>
          </div>
        </div>
      )}
      <div className="stats-images">
        {images.map(f => {
          const src = `${API}/projects/${project}/stats/${encodeURIComponent(f)}`;
          return (
            <div
              key={f}
              className="stats-image-card"
              onClick={() => onImageClick?.(src, f)}
            >
              <img src={src} alt={f} loading="lazy" />
              <div className="stats-image-footer">
                <span className="stats-image-name">{f.replace(/\.[^.]+$/, '')}</span>
                <svg className="view-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M15 3h6v6"/><path d="M10 14L21 3"/><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/>
                </svg>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
