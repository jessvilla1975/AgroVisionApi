import { useState, useEffect, useCallback } from 'react';
import {
  cancelPreprocess,
  listPreprocessed,
  preprocessedDownloadUrl,
  preprocessedImageUrl,
  startPreprocess
} from '../api/preprocessApi';
import './PreprocessPanel.css';

const PIPELINE_OPTIONS = [
  { value: 'none', label: 'Sin pipeline' },
  { value: 'piedras', label: 'Piedras' },
  { value: 'malezas', label: 'Malezas' },
  { value: 'despoblacion', label: 'Despoblación' },
  { value: 'estres', label: 'Estrés' },
  { value: 'custom', label: 'Personalizado' },
];

const DEFAULT_PARAMS = {
  exposure: 1.0,
  contrast: 11,
  saturation: 169,
  intensity: 107,
  hue: -18,
};

const PIEDRAS_DEFAULT_PARAMS = {
  exposure: 0.75,
  contrast: 50,
  saturation: 100,
  intensity: 100,
  hue: 0,
};

/** Preset Despoblación: exposición 75%, contraste 0, Otsu + morfología cierre k=3 */
const DESPOBLACION_DEFAULT_PARAMS = {
  exposure: 0.75,
  contrast: 0,
  saturation: 100,
  intensity: 100,
  hue: 0,
};

/** Estrés: resalta el amarillo foliar sin teñir la caña sana. */
const ESTRES_DEFAULT_PARAMS = {
  exposure: 0.95,
  contrast: 25,
  saturation: 170,
  intensity: 108,
  hue: -4,
};

export const PREPROCESS_PRESETS = {
  malezas: DEFAULT_PARAMS,
  piedras: PIEDRAS_DEFAULT_PARAMS,
  despoblacion: DESPOBLACION_DEFAULT_PARAMS,
  estres: ESTRES_DEFAULT_PARAMS
};

const ESTRES_EXG_VIEWS = [
  {
    id: 'none',
    label: 'Ninguno',
    hint: 'Solo el color Vivo. No calcula el ExG.',
  },
  {
    id: 'a',
    label: 'ExG a',
    hint: 'Índice en grises. La caña verde queda clara y la hoja con menos verde queda oscura.',
  },
  {
    id: 'b',
    label: 'ExG b',
    hint: 'El mismo índice en color. Verde es caña sana, amarillo es estrés intermedio y rosado es la zona con menos verde.',
  },
  {
    id: 'c',
    label: 'ExG c',
    hint: 'Realza la hoja seca en amarillo. La caña verde queda oscura, de fondo.',
  },
];

function buildDespoblacionSteps() {
  return {
    ...JSON.parse(JSON.stringify(DEFAULT_STEPS)),
    otsu: true,
    morphological: { enabled: true, op: 'close', kernel_size: 3 },
  };
}

const DEFAULT_STEPS = {
  lab_l_after_piedras: false,
  otsu_after_lab: false,
  bilateral: { enabled: false, d: 9, sigma_color: 75, sigma_space: 75 },
  normalize_01: false,
  clahe: { enabled: false, clip_limit: 2.0, tile_size: 8 },
  gamma: { enabled: false, value: 1.0 },
  brightness_delta: 0,
  butterworth: { enabled: false, cutoff: 30, order: 2 },
  boxcox: { enabled: false, lam: 0.5 },
  lab_l: false,
  exg: false,
  exg_otsu: false,
  hsv_channel: null,
  otsu: false,
  morphological: { enabled: false, op: 'open', kernel_size: 5 },
};

const OUTPUT_FORMATS = [
  { value: 'jpeg', label: 'JPEG calidad 100% (4:4:4)' },
  { value: 'png', label: 'PNG sin pérdida' },
];

export default function PreprocessPanel({
  project,
  onImageClick,
  refreshTrigger,
  preprocessProgress,
  preprocessStatus,
  preprocessMessage,
  preprocessCacheKey = 0,
  hideGrid,
  onTilesUpdate,
  onResetPreprocess,
}) {
  const [pipeline, setPipeline] = useState('custom');
  const [params, setParams] = useState({ ...DEFAULT_PARAMS });
  const [steps, setSteps] = useState(JSON.parse(JSON.stringify(DEFAULT_STEPS)));
  const [outputFormat, setOutputFormat] = useState('jpeg');
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [tiles, setTiles] = useState([]);
  const [showBasic, setShowBasic] = useState(true);
  const [showPipeline, setShowPipeline] = useState(false);

  function handlePipelineChange(nextPipeline) {
    setPipeline(nextPipeline);
    setShowPipeline(true);
    if (nextPipeline === 'piedras') {
      setParams({ ...PIEDRAS_DEFAULT_PARAMS });
      setSteps(JSON.parse(JSON.stringify(DEFAULT_STEPS)));
    } else if (nextPipeline === 'malezas') {
      setParams({ ...DEFAULT_PARAMS });
      setSteps(JSON.parse(JSON.stringify(DEFAULT_STEPS)));
    } else if (nextPipeline === 'despoblacion') {
      setParams({ ...DESPOBLACION_DEFAULT_PARAMS });
      setSteps(buildDespoblacionSteps());
    } else if (nextPipeline === 'estres') {
      setParams({ ...ESTRES_DEFAULT_PARAMS });
      setSteps({ ...JSON.parse(JSON.stringify(DEFAULT_STEPS)), exg_view: 'a' });
    } else if (nextPipeline === 'none' || nextPipeline === 'custom') {
      setSteps(JSON.parse(JSON.stringify(DEFAULT_STEPS)));
    }
  }

  const loadTiles = useCallback(() => {
    if (!project) return;
    listPreprocessed(project)
      .then(data => { setTiles(data); onTilesUpdate?.(data); })
      .catch(() => { setTiles([]); onTilesUpdate?.([]); });
  }, [project, onTilesUpdate]);

  useEffect(() => { loadTiles(); }, [loadTiles, refreshTrigger]);

  useEffect(() => {
    if (preprocessStatus === 'completed' || preprocessStatus === 'error' || preprocessStatus === 'cancelled') {
      setProcessing(false);
      loadTiles();
    } else if (preprocessStatus === 'starting') {
      setProcessing(true);
      setError('');
      setTiles([]);
      onTilesUpdate?.([]);
    }
  }, [preprocessStatus, loadTiles, onTilesUpdate]);

  useEffect(() => {
    if (preprocessProgress?.filename && preprocessProgress?.sizeMB !== undefined) {
      setTiles(prev => {
        if (prev.some(t => t.name === preprocessProgress.filename)) return prev;
        const next = [...prev, { name: preprocessProgress.filename, sizeMB: String(preprocessProgress.sizeMB) }];
        onTilesUpdate?.(next);
        return next;
      });
    }
  }, [preprocessProgress, onTilesUpdate]);

  function updateParam(key, value) {
    setParams(p => ({ ...p, [key]: value }));
  }

  function updateStep(key, value) {
    setSteps(s => ({ ...s, [key]: value }));
  }

  function setExgView(view) {
    setSteps(s => ({ ...s, exg_view: view }));
  }

  function updateStepObj(key, field, value) {
    setSteps(s => ({ ...s, [key]: { ...s[key], [field]: value } }));
  }

  async function handlePreprocess() {
    if (!project) {
      setError('Selecciona un proyecto antes de preprocesar.');
      return;
    }
    setProcessing(true);
    setError('');
    setTiles([]);
    onResetPreprocess?.();
    try {
      await startPreprocess(project, { ...params, pipeline, steps, outputFormat });
    } catch (err) {
      const message = err.message || 'No se pudo conectar con el servidor';
      setError(message);
      setProcessing(false);
    }
  }

  async function handleCancel() {
    try {
      await cancelPreprocess(project);
    } catch (err) {
      setError(err.message || 'No se pudo cancelar el preprocesamiento');
    }
  }

  const progress = preprocessProgress || {};
  const totalMB = tiles.reduce((s, t) => s + parseFloat(t.sizeMB), 0).toFixed(1);
  const statusText = error
    || (preprocessStatus === 'error' || preprocessStatus === 'completed' || preprocessStatus === 'cancelled'
      ? preprocessMessage
      : '')
    || (processing && preprocessMessage)
    || '';
  const statusKind = error || preprocessStatus === 'error'
    ? 'error'
    : preprocessStatus === 'completed'
      ? 'ok'
      : processing
        ? 'running'
        : '';

  return (
    <div className="preprocess-panel">
      <div className="preprocess-header">
        <div className="preprocess-pipeline-row">
          <label>Pipeline:</label>
          <select value={pipeline} onChange={e => handlePipelineChange(e.target.value)} disabled={processing}>
            {PIPELINE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div className="preprocess-pipeline-row">
          <label>Formato salida:</label>
          <select value={outputFormat} onChange={e => setOutputFormat(e.target.value)} disabled={processing}>
            {OUTPUT_FORMATS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </div>
        <div className="preprocess-actions">
          {processing ? (
            <button className="preprocess-btn cancel" onClick={handleCancel}>Cancelar</button>
          ) : (
            <button className="preprocess-btn start" onClick={handlePreprocess}>
              Preprocesar Imagenes
            </button>
          )}
        </div>
      </div>

      {statusText && (
        <div className={`preprocess-status preprocess-status--${statusKind || 'info'}`}>
          {statusText}
        </div>
      )}

      {(processing || progress.total > 0) && (
        <div className="preprocess-progress">
          <div className="preprocess-progress-bar">
            <div
              className={`preprocess-progress-fill${progress.total > 0 ? '' : ' is-indeterminate'}`}
              style={{ width: progress.total > 0 ? `${(progress.current / progress.total) * 100}%` : '30%' }}
            />
          </div>
          <span className="preprocess-progress-text">
            {progress.total > 0
              ? `${progress.current || 0}/${progress.total}${progress.filename ? ` - ${progress.filename}` : ''}`
              : 'Iniciando preprocesamiento...'}
          </span>
        </div>
      )}

      <div className="preprocess-sections">
        <button className="section-toggle" onClick={() => setShowBasic(!showBasic)}>
          <span className={`toggle-arrow ${showBasic ? 'open' : ''}`}>&#9654;</span>
          Ajustes Basicos
        </button>
        {showBasic && (
          <div className="section-content">
            <SliderRow label="Exposicion" value={params.exposure} min={0.5} max={1} step={0.01}
              display={`${Math.round(params.exposure * 100)}%`}
              onChange={v => updateParam('exposure', v)} disabled={processing} />
            <SliderRow label="Contraste" value={params.contrast} min={-100} max={100} step={1}
              display={params.contrast}
              onChange={v => updateParam('contrast', v)} disabled={processing} />
            <SliderRow label="Saturacion" value={params.saturation} min={0} max={200} step={1}
              display={`${params.saturation}%`}
              onChange={v => updateParam('saturation', v)} disabled={processing} />
            <SliderRow label="Intensidad" value={params.intensity} min={0} max={200} step={1}
              display={`${params.intensity}%`}
              onChange={v => updateParam('intensity', v)} disabled={processing} />
            <SliderRow label="Matiz" value={params.hue} min={-180} max={180} step={1}
              display={`${params.hue}\u00B0`}
              onChange={v => updateParam('hue', v)} disabled={processing} />
          </div>
        )}

        {pipeline === 'piedras' && (
          <>
            <button className="section-toggle" onClick={() => setShowPipeline(!showPipeline)}>
              <span className={`toggle-arrow ${showPipeline ? 'open' : ''}`}>&#9654;</span>
              Opciones Piedras
            </button>
            {showPipeline && (
              <div className="section-content">
                <p className="preprocess-preset-hint">
                  Solo los ajustes básicos: exposición, contraste, saturación, intensidad y matiz.
                </p>
              </div>
            )}
          </>
        )}

        {pipeline === 'malezas' && (
          <>
            <button className="section-toggle" onClick={() => setShowPipeline(!showPipeline)}>
              <span className={`toggle-arrow ${showPipeline ? 'open' : ''}`}>&#9654;</span>
              Opciones Malezas
            </button>
            {showPipeline && (
              <div className="section-content">
                <p className="preprocess-preset-hint">
                  Solo ajustes basicos de color para entrenamiento Roboflow. Sin Otsu ni umbral binario.
                </p>
              </div>
            )}
          </>
        )}

        {pipeline === 'estres' && (
          <>
            <button className="section-toggle" onClick={() => setShowPipeline(!showPipeline)}>
              <span className={`toggle-arrow ${showPipeline ? 'open' : ''}`}>&#9654;</span>
              Opciones Estrés
            </button>
            {showPipeline && (
              <div className="section-content">
                <p className="preprocess-preset-hint">
                  Exposición 95%, contraste 25, saturación 170%, intensidad 108% y matiz −4°.
                </p>
                <div className="exg-view-row">
                  {ESTRES_EXG_VIEWS.map(option => (
                    <button
                      key={option.id}
                      type="button"
                      className={`exg-view-btn${(steps.exg_view || 'a') === option.id ? ' active' : ''}`}
                      onClick={() => setExgView(option.id)}
                      disabled={processing}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <p className="preprocess-preset-hint">
                  {ESTRES_EXG_VIEWS.find(option => option.id === (steps.exg_view || 'a'))?.hint}
                </p>
                <div className="exg-view-row">
                  <button
                    type="button"
                    className={`exg-view-btn${steps.quitar_surcos ? ' active' : ''}`}
                    onClick={() => updateStep('quitar_surcos', !steps.quitar_surcos)}
                    disabled={processing}
                  >
                    Quitar surcos
                  </button>
                </div>
                <p className="preprocess-preset-hint">
                  {steps.quitar_surcos
                    ? 'El suelo entre las hileras queda en negro. La caña verde y la hoja seca de la hilera se mantienen, con la vista de color que elegiste.'
                    : 'Opcional. Quita el surco que corre entre los cultivos y deja las plantas como están.'}
                </p>
              </div>
            )}
          </>
        )}

        {pipeline === 'despoblacion' && (
          <>
            <button className="section-toggle" onClick={() => setShowPipeline(!showPipeline)}>
              <span className={`toggle-arrow ${showPipeline ? 'open' : ''}`}>&#9654;</span>
              Opciones Despoblación
            </button>
            {showPipeline && (
              <div className="section-content">
                <CheckRow label="Otsu (umbral binario)" checked disabled />
                <div className="param-row">
                  <label>Morfología</label>
                  <span className="param-value">Cierre · kernel 3</span>
                </div>
                <p className="preprocess-preset-hint">
                  Ajustes básicos: exposición 75%, contraste 0, saturación e intensidad 100%.
                </p>
              </div>
            )}
          </>
        )}

        {pipeline === 'custom' && (
          <>
            <button className="section-toggle" onClick={() => setShowPipeline(!showPipeline)}>
              <span className={`toggle-arrow ${showPipeline ? 'open' : ''}`}>&#9654;</span>
              Pipeline Personalizado
            </button>
            {showPipeline && (
              <div className="section-content">
                <GroupToggle label="Filtro Bilateral" enabled={steps.bilateral.enabled}
                  onToggle={v => updateStepObj('bilateral', 'enabled', v)} disabled={processing}>
                  <NumRow label="d" value={steps.bilateral.d} min={1} max={15} step={2}
                    onChange={v => updateStepObj('bilateral', 'd', v)} disabled={processing} />
                  <NumRow label="Sigma color" value={steps.bilateral.sigma_color} min={1} max={200} step={1}
                    onChange={v => updateStepObj('bilateral', 'sigma_color', v)} disabled={processing} />
                  <NumRow label="Sigma espacio" value={steps.bilateral.sigma_space} min={1} max={200} step={1}
                    onChange={v => updateStepObj('bilateral', 'sigma_space', v)} disabled={processing} />
                </GroupToggle>

                <CheckRow label="Normalizar [0,1]" checked={steps.normalize_01}
                  onChange={v => updateStep('normalize_01', v)} disabled={processing} />

                <GroupToggle label="CLAHE" enabled={steps.clahe.enabled}
                  onToggle={v => updateStepObj('clahe', 'enabled', v)} disabled={processing}>
                  <NumRow label="Clip limit" value={steps.clahe.clip_limit} min={0.1} max={8} step={0.1}
                    onChange={v => updateStepObj('clahe', 'clip_limit', v)} disabled={processing} />
                  <NumRow label="Tile size" value={steps.clahe.tile_size} min={2} max={16} step={1}
                    onChange={v => updateStepObj('clahe', 'tile_size', v)} disabled={processing} />
                </GroupToggle>

                <GroupToggle label="Gamma" enabled={steps.gamma.enabled}
                  onToggle={v => updateStepObj('gamma', 'enabled', v)} disabled={processing}>
                  <SliderRow label="Valor" value={steps.gamma.value} min={0.2} max={3} step={0.05}
                    display={steps.gamma.value.toFixed(2)}
                    onChange={v => updateStepObj('gamma', 'value', v)} disabled={processing} />
                </GroupToggle>

                <div className="param-row">
                  <label>Brillo delta</label>
                  <input type="number" value={steps.brightness_delta} min={-100} max={100}
                    onChange={e => updateStep('brightness_delta', Number(e.target.value))} disabled={processing} />
                </div>

                <GroupToggle label="Butterworth" enabled={steps.butterworth.enabled}
                  onToggle={v => updateStepObj('butterworth', 'enabled', v)} disabled={processing}>
                  <NumRow label="Cutoff" value={steps.butterworth.cutoff} min={1} max={200} step={1}
                    onChange={v => updateStepObj('butterworth', 'cutoff', v)} disabled={processing} />
                  <NumRow label="Orden" value={steps.butterworth.order} min={1} max={6} step={1}
                    onChange={v => updateStepObj('butterworth', 'order', v)} disabled={processing} />
                </GroupToggle>

                <GroupToggle label="Box-Cox" enabled={steps.boxcox.enabled}
                  onToggle={v => updateStepObj('boxcox', 'enabled', v)} disabled={processing}>
                  <NumRow label="Lambda" value={steps.boxcox.lam} min={-2} max={2} step={0.1}
                    onChange={v => updateStepObj('boxcox', 'lam', v)} disabled={processing} />
                </GroupToggle>

                <div className="custom-separator" />

                <CheckRow label="LAB L* (luminancia)" checked={steps.lab_l}
                  onChange={v => { updateStep('lab_l', v); if (v) { updateStep('exg', false); updateStep('hsv_channel', null); } }}
                  disabled={processing} />
                <CheckRow label="ExG (verde en exceso)" checked={steps.exg}
                  onChange={v => { updateStep('exg', v); if (v) { updateStep('lab_l', false); updateStep('hsv_channel', null); } }}
                  disabled={processing} />
                {steps.exg && (
                  <CheckRow label="ExG + Otsu" checked={steps.exg_otsu}
                    onChange={v => updateStep('exg_otsu', v)} disabled={processing} indent />
                )}
                <div className="param-row">
                  <label>Canal HSV</label>
                  <select value={steps.hsv_channel || ''} disabled={processing}
                    onChange={e => { const v = e.target.value || null; updateStep('hsv_channel', v); if (v) { updateStep('lab_l', false); updateStep('exg', false); } }}>
                    <option value="">Ninguno</option>
                    <option value="h">H (matiz)</option>
                    <option value="s">S (saturacion)</option>
                    <option value="v">V (valor)</option>
                  </select>
                </div>

                <div className="custom-separator" />

                <CheckRow label="Otsu (umbral binario)" checked={steps.otsu}
                  onChange={v => updateStep('otsu', v)} disabled={processing} />

                <GroupToggle label="Morfologia" enabled={steps.morphological.enabled}
                  onToggle={v => updateStepObj('morphological', 'enabled', v)} disabled={processing}>
                  <div className="param-row">
                    <label>Operacion</label>
                    <select value={steps.morphological.op} disabled={processing}
                      onChange={e => updateStepObj('morphological', 'op', e.target.value)}>
                      <option value="open">Apertura</option>
                      <option value="close">Cierre</option>
                      <option value="both">Ambas</option>
                    </select>
                  </div>
                  <NumRow label="Kernel" value={steps.morphological.kernel_size} min={3} max={21} step={2}
                    onChange={v => updateStepObj('morphological', 'kernel_size', v)} disabled={processing} />
                </GroupToggle>
              </div>
            )}
          </>
        )}
      </div>

      {!hideGrid && tiles.length > 0 && (
        <>
          <div className="preprocess-summary">
            <span className="pp-count">{tiles.length}</span>
            <span className="pp-label">imagenes preprocesadas</span>
            <span className="pp-sep">&middot;</span>
            <span className="pp-total">{totalMB} MB total</span>
          </div>
          <div className="preprocess-grid">
            {tiles.map(tile => {
              const src = preprocessedImageUrl(project, tile.name, preprocessCacheKey);
              return (
                <div key={`${tile.name}-${preprocessCacheKey}`} className="pp-card" title={tile.name}>
                  <div className="pp-thumb" onClick={() => onImageClick?.(src, tile.name)}>
                    <img src={src} alt={tile.name} loading="lazy" />
                    <div className="pp-hover-overlay">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M15 3h6v6"/><path d="M10 14L21 3"/><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/>
                      </svg>
                      <span className="pp-hover-name">{tile.name}</span>
                    </div>
                  </div>
                  <div className="pp-info">
                    <span className="pp-size">{tile.sizeMB} MB</span>
                    <a href={preprocessedDownloadUrl(project, tile.name)} className="pp-dl" download onClick={e => e.stopPropagation()} title="Descargar">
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

function SliderRow({ label, value, min, max, step, display, onChange, disabled }) {
  return (
    <div className="param-row slider-row">
      <label>{label}</label>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))} disabled={disabled} />
      <span className="param-value">{display}</span>
    </div>
  );
}

function NumRow({ label, value, min, max, step, onChange, disabled }) {
  return (
    <div className="param-row">
      <label>{label}</label>
      <input type="number" value={value} min={min} max={max} step={step}
        onChange={e => onChange(Number(e.target.value))} disabled={disabled} />
    </div>
  );
}

function CheckRow({ label, checked, onChange, disabled, indent }) {
  return (
    <div className={`param-row check-row ${indent ? 'indent' : ''}`}>
      <label>
        <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} disabled={disabled} />
        {label}
      </label>
    </div>
  );
}

function GroupToggle({ label, enabled, onToggle, disabled, children }) {
  return (
    <div className={`group-toggle ${enabled ? 'active' : ''}`}>
      <div className="group-toggle-header">
        <label>
          <input type="checkbox" checked={enabled} onChange={e => onToggle(e.target.checked)} disabled={disabled} />
          {label}
        </label>
      </div>
      {enabled && <div className="group-toggle-body">{children}</div>}
    </div>
  );
}
