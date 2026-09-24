import { useMemo } from 'react';
import './FilesPanel.css';

const API = 'http://localhost:4000/api';

export default function FilesPanel({ files, project, onImageClick }) {
  const { statsImages, otherFiles } = useMemo(() => {
    const statsImages = [];
    const otherFiles = [];
    for (const f of files) {
      if (/^opensfm\/stats\/.*\.(png|jpg|jpeg)$/i.test(f)) {
        const filename = f.split('/').pop();
        statsImages.push({ path: f, filename });
      } else {
        otherFiles.push(f);
      }
    }
    return { statsImages, otherFiles };
  }, [files]);

  return (
    <div className="files-panel">
      {statsImages.length > 0 && (
        <div className="files-stats-previews">
          {statsImages.map(img => {
            const src = `${API}/projects/${project}/stats/${encodeURIComponent(img.filename)}`;
            return (
              <div
                key={img.path}
                className="files-preview-card"
                onClick={() => onImageClick?.(src, img.filename)}
              >
                <img src={`${src}?t=${Date.now()}`} alt={img.filename} loading="lazy" />
                <span className="files-preview-name">{img.filename.replace(/\.[^.]+$/, '')}</span>
              </div>
            );
          })}
        </div>
      )}
      <div className="files-list">
        {otherFiles.map((f, i) => {
          const isDir = f.startsWith('\u{1F4C1}');
          return (
            <div key={i} className={`file-item ${isDir ? 'is-dir' : ''}`}>
              <span className="file-icon">{isDir ? '\u{1F4C1}' : '\u{1F4C4}'}</span>
              <span className="file-name">{f.replace('\u{1F4C1} ', '')}</span>
              <span className={`file-badge ${isDir ? 'file-badge--dir' : 'file-badge--done'}`}>
                {isDir ? 'carpeta' : 'listo'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
