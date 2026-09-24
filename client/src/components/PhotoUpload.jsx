import { useRef, useState } from 'react';
import './PhotoUpload.css';

export default function PhotoUpload({ onUpload, progress, disabled }) {
  const inputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);

  function handleDrop(e) {
    e.preventDefault();
    setDragActive(false);
    if (disabled) return;
    const files = [...e.dataTransfer.files].filter(f => /\.(jpg|jpeg|png|tif|tiff)$/i.test(f.name));
    if (files.length) onUpload(files);
  }

  function handleChange(e) {
    const files = [...e.target.files];
    if (files.length) onUpload(files);
    e.target.value = '';
  }

  return (
    <div className="photo-upload">
      <label className="section-label">Subir Fotos</label>
      <div
        className={`drop-zone ${dragActive ? 'active' : ''} ${disabled ? 'disabled' : ''}`}
        onDragOver={e => { e.preventDefault(); setDragActive(true); }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        onClick={() => !disabled && inputRef.current?.click()}
      >
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
          <polyline points="17 8 12 3 7 8"/>
          <line x1="12" y1="3" x2="12" y2="15"/>
        </svg>
        <span className="drop-text">Arrastra fotos aquí o haz clic</span>
        <span className="drop-hint">JPG, PNG, TIFF — fotos con GPS</span>
      </div>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.tif,.tiff"
        onChange={handleChange}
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
    </div>
  );
}
