import { useRef, useState } from 'react';
import './PhotoUpload.css';

export default function OrthophotoUpload({ onUpload, progress, status, disabled }) {
  const inputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);

  function selectFile(files) {
    if (disabled) return;
    const file = [...files].find((item) => /\.(tif|tiff)$/i.test(item.name));
    if (file) onUpload(file);
  }

  function handleDrop(event) {
    event.preventDefault();
    setDragActive(false);
    selectFile(event.dataTransfer.files);
  }

  return (
    <div className="photo-upload">
      <label className="section-label">Ortomosaico del proyecto</label>
      <div
        className={`drop-zone ${dragActive ? 'active' : ''} ${disabled ? 'disabled' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        onClick={() => !disabled && inputRef.current?.click()}
      >
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M4 19V5a2 2 0 0 1 2-2h9l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/>
          <path d="M14 3v6h6M8 15h8M12 11v8"/>
        </svg>
        <span className="drop-text">Arrastra el GeoTIFF o haz clic</span>
        <span className="drop-hint">Un archivo .TIF o .TIFF georreferenciado</span>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept=".tif,.tiff,image/tiff"
        onChange={(event) => {
          selectFile(event.target.files);
          event.target.value = '';
        }}
        style={{ display: 'none' }}
      />
      {progress !== null && (
        <div className="upload-progress">
          <div className="progress-bar">
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>
          <span className="progress-text">{progress}%</span>
        </div>
      )}
      {status && <div className="drop-hint" style={{ marginTop: 8 }}>{status}</div>}
    </div>
  );
}
