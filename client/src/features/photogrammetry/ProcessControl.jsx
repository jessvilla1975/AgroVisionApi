import './ProcessControl.css';

const STATUS_CONFIG = {
  idle: { label: 'Procesar Ortomosaico', icon: '▶', className: '' },
  starting: { label: 'Iniciando...', icon: '⟳', className: 'processing' },
  started: { label: 'Procesando...', icon: '⟳', className: 'processing' },
  processing: { label: 'Procesando...', icon: '⟳', className: 'processing' },
  completed: { label: 'Completado', icon: '✓', className: 'completed' },
  error: { label: 'Error - Reintentar', icon: '✕', className: 'error' },
  cancelled: { label: 'Cancelado - Reintentar', icon: '⊘', className: 'error' },
};

/** Debe coincidir con las claves de ODM_QUALITY_PRESETS en el servidor */
export const PROCESS_QUALITY_OPTIONS = [
  { id: 'alta', label: 'Alta calidad', hint: '~2 cm/px, features y nube altas. Más tiempo y RAM.' },
  { id: 'media', label: 'Media', hint: '~5 cm/px, calidad media. Buen equilibrio.' },
  { id: 'rapida', label: 'Rápida', hint: '(velocidad, no calidad).' },
];

export default function ProcessControl({
  onProcess,
  onCancel,
  status,
  disabled,
  photoCount,
  progress,
  quality,
  onQualityChange
}) {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.idle;
  const isProcessing = ['starting', 'started', 'processing'].includes(status);
  const percent = progress?.percent ?? 0;
  const stage = progress?.stage ?? '';
  const optionMeta = PROCESS_QUALITY_OPTIONS.find(o => o.id === quality) || PROCESS_QUALITY_OPTIONS[0];

  return (
    <div className="process-control">
      <label className="section-label">Procesamiento</label>

      <div className="photo-count">
        <span className="count-number">{photoCount}</span>
        <span className="count-label">fotos cargadas</span>
      </div>

      <div className="quality-row">
        <label className="quality-label" htmlFor="process-quality-select">Calidad del ortomosaico</label>
        <select
          id="process-quality-select"
          className="quality-select"
          value={quality}
          onChange={(e) => onQualityChange(e.target.value)}
          disabled={disabled || isProcessing}
        >
          {PROCESS_QUALITY_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
        <p className="quality-hint">{optionMeta.hint}</p>
      </div>

      <button
        className={`process-btn ${config.className}`}
        onClick={isProcessing ? undefined : onProcess}
        disabled={(disabled && !isProcessing) || (status === 'completed')}
      >
        <span className={`btn-icon ${isProcessing ? 'spin' : ''}`}>{config.icon}</span>
        {config.label}
      </button>

      {(isProcessing || status === 'completed') && (
        <div className="process-progress">
          <div className="progress-header">
            <span className="progress-stage">{stage || 'Preparando...'}</span>
            <span className="progress-percent">{percent}%</span>
          </div>
          <div className="progress-track">
            <div
              className={`progress-bar-fill ${status === 'completed' ? 'complete' : ''}`}
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      )}

      {isProcessing && (
        <button className="cancel-btn" onClick={onCancel}>
          Cancelar Proceso
        </button>
      )}

      <div className="odm-params">
        <span className="param">Opción: {optionMeta.label}</span>
        {(quality === 'alta' || quality === 'media') && (
          <span className="param">DSM + DTM</span>
        )}
        {quality === 'alta' && (<>
          <span className="param">Resolución: 2 cm/px</span>
          <span className="param">PC / features: high</span>
        </>)}
        {quality === 'media' && (<>
          <span className="param">Resolución: 5 cm/px</span>
          <span className="param">PC / features: medium</span>
        </>)}
        {quality === 'rapida' && (
          <span className="param">--fast-orthophoto (valores por defecto ODM)</span>
        )}
      </div>
    </div>
  );
}
