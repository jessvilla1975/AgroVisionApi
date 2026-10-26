import { useEffect, useMemo, useState } from 'react';
import LineChart from '../../../shared/ui/LineChart';
import {
  browseTrainingFolder,
  cancelCustomTraining,
  dismissCustomTraining,
  getTrainingOptions,
  getTrainingStatus,
  inspectTrainingDataset,
  startCustomTraining
} from '../api/customTrainingApi';
import './CustomTrainingView.css';

const CATEGORIES = [
  { id: 'stress', label: 'Estrés' },
  { id: 'stones', label: 'Piedras' },
  { id: 'weeds', label: 'Malezas' },
  { id: 'custom', label: 'Personalizado' }
];

const SIZES = [
  { id: 'n', label: 'Nano' },
  { id: 's', label: 'Small' },
  { id: 'm', label: 'Medium' },
  { id: 'l', label: 'Large' },
  { id: 'x', label: 'XLarge' }
];

const OPTIMIZERS = ['AdamW', 'SGD', 'Adam', 'NAdam', 'RAdam', 'RMSProp', 'auto'];

const PRESETS = [
  { id: 'rapido', label: 'Rápido', hint: 'Nano · 40 épocas', values: { size: 'n', epochs: 40, batch: 16, imgsz: 512, patience: 0, optimizer: 'AdamW' } },
  { id: 'equilibrado', label: 'Equilibrado', hint: 'Medium · 120 épocas', values: { size: 'm', epochs: 120, batch: 8, imgsz: 640, patience: 0, optimizer: 'AdamW' } },
  { id: 'calidad', label: 'Calidad', hint: 'Large · 200 épocas', values: { size: 'l', epochs: 200, batch: 4, imgsz: 640, patience: 0, optimizer: 'AdamW' } }
];

const INITIAL = {
  category: 'custom',
  task: 'detect',
  size: 'm',
  epochs: 120,
  batch: 8,
  imgsz: 640,
  optimizer: 'AdamW',
  device: '0',
  patience: 0,
  lr0: 0.001,
  lrf: 0.01,
  momentum: 0.937,
  weightDecay: 0.0005,
  warmupEpochs: 3,
  mosaic: 1,
  closeMosaic: 10,
  hsvH: 0.015,
  hsvS: 0.7,
  hsvV: 0.4,
  flipud: 0,
  fliplr: 0.5,
  degrees: 0,
  scale: 0.5,
  translate: 0.1,
  erasing: 0.4,
  cosLr: true,
  seed: 42,
  workers: 0,
  runName: ''
};

function formatDuration(seconds) {
  if (seconds === null || seconds === undefined) return '—';
  const value = Math.max(0, Math.round(seconds));
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const secs = value % 60;
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}

function formatMb(value) {
  if (value === null || value === undefined) return '—';
  return value >= 1024 ? `${(value / 1024).toFixed(1)} GB` : `${Math.round(value)} MB`;
}

function Metric({ label, value, digits = 3 }) {
  const text = value === null || value === undefined ? '—' : Number(value).toFixed(digits);
  return (
    <span className="ct-metric">
      {label}
      <b>{text}</b>
    </span>
  );
}

function Gauge({ value, label, tone = 'accent' }) {
  const radius = 28;
  const circ = 2 * Math.PI * radius;
  const pct = value === null || value === undefined ? 0 : Math.min(100, Math.max(0, value));
  return (
    <div className={`ct-gauge ct-gauge--${tone}`}>
      <svg viewBox="0 0 80 80" aria-label={label}>
        <circle cx="40" cy="40" r={radius} className="ct-gauge-track" />
        <circle
          cx="40"
          cy="40"
          r={radius}
          className="ct-gauge-fill"
          strokeDasharray={`${(pct / 100) * circ} ${circ}`}
          transform="rotate(-90 40 40)"
        />
        <text x="40" y="45">{value === null || value === undefined ? '—' : `${Math.round(pct)}%`}</text>
      </svg>
      <span>{label}</span>
    </div>
  );
}

function UsageBar({ used, total, label }) {
  const pct = used && total ? Math.min(100, (used / total) * 100) : 0;
  return (
    <div className="ct-usage">
      <div className="ct-usage-row">
        <span>{label}</span>
        <b>{used == null ? '—' : `${formatMb(used)} / ${formatMb(total)}`}</b>
      </div>
      <div className="ct-usage-track">
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Sparkline({ values, color }) {
  if (!values?.length) return <div className="ct-spark-empty" />;
  const width = 140;
  const height = 36;
  const max = Math.max(...values, 1);
  const points = values.map((value, index) => {
    const x = (index / Math.max(values.length - 1, 1)) * width;
    const y = height - (value / max) * (height - 4) - 2;
    return `${x},${y}`;
  }).join(' ');
  return (
    <svg className="ct-spark" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.6" />
    </svg>
  );
}

function ProgressBar({ current, total, label }) {
  const pct = total ? Math.min(100, (current / total) * 100) : 0;
  return (
    <div className="ct-progress">
      <div className="ct-usage-row">
        <span>{label}</span>
        <b>{current} / {total || '—'}</b>
      </div>
      <div className="ct-usage-track ct-usage-track--tall">
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function FolderBrowser({ open, startPath, onClose, onPick }) {
  const [listing, setListing] = useState(null);
  const [error, setError] = useState('');

  function load(folder) {
    browseTrainingFolder(folder)
      .then((data) => {
        setListing(data);
        setError('');
      })
      .catch((err) => setError(err.message));
  }

  useEffect(() => {
    if (open) load(startPath || '');
  }, [open, startPath]);

  if (!open) return null;
  return (
    <div className="ct-modal-backdrop" onClick={onClose}>
      <div className="ct-modal" onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <h3>Elegir carpeta de Roboflow</h3>
            <p>{listing?.path || 'Unidades de este equipo'}</p>
          </div>
          <button type="button" className="ct-icon-btn" onClick={onClose} aria-label="Cerrar">
            <span className="material-icons">close</span>
          </button>
        </header>
        {error && <div className="ct-error">{error}</div>}
        <div className="ct-drives">
          {(listing?.drives || []).map((drive) => (
            <button key={drive.path} type="button" onClick={() => load(drive.path)}>{drive.name}</button>
          ))}
        </div>
        <div className="ct-folders">
          {listing?.parent && (
            <button type="button" className="ct-folder" onClick={() => load(listing.parent)}>
              <span className="material-icons">arrow_upward</span>
              Subir
            </button>
          )}
          {(listing?.dirs || []).map((dir) => (
            <button
              key={dir.path}
              type="button"
              className={`ct-folder${dir.hasYaml ? ' ct-folder--yaml' : ''}`}
              onClick={() => load(dir.path)}
              onDoubleClick={() => { onPick(dir.path); onClose(); }}
            >
              <span className="material-icons">{dir.hasYaml ? 'folder_special' : 'folder'}</span>
              <span>{dir.name}</span>
              {dir.hasYaml && <em>data.yaml</em>}
            </button>
          ))}
          {!listing?.dirs?.length && <p className="ct-muted">No hay subcarpetas aquí.</p>}
        </div>
        <footer>
          <button type="button" className="ct-btn" onClick={onClose}>Cancelar</button>
          <button
            type="button"
            className="ct-btn ct-btn--cta"
            disabled={!listing?.path}
            onClick={() => { onPick(listing.path); onClose(); }}
          >
            Usar esta carpeta
          </button>
        </footer>
      </div>
    </div>
  );
}

const BASIC_HINTS = {
  category: 'Carpeta donde se guarda el entrenamiento. Estrés, Piedras o Malezas lo dejan listo para detectar; Personalizado es solo para experimentar.',
  task: 'Bounding box dibuja un rectángulo alrededor del objeto. Segmentación recorta su forma exacta (necesita polígonos en el dataset).',
  size: 'Tamaño de YOLOv8. Nano es rápido y cabe en poca VRAM. Medium es el equilibrio habitual. Large y XLarge son más precisos pero más pesados.',
  optimizer: 'Cómo el modelo corrige sus pesos. AdamW suele ir bien. SGD es más clásico y estable. Auto deja que YOLO elija.',
  epochs: 'Cuántas veces el modelo ve todo el dataset. Más épocas = más aprendizaje, pero si te pasas puede memorizar en vez de generalizar.',
  batch: 'Imágenes que procesa a la vez. Más alto va más rápido, pero consume más VRAM. Si se queda sin memoria, bájalo a 4 u 8.',
  imgsz: 'Lado en píxeles al que se redimensiona cada foto. 640 es el estándar. 512 ahorra VRAM; 1280 ve más detalle y tarda más.',
  patience: 'Cuántas épocas puede pasar sin mejorar el mAP antes de que YOLO corte el entrenamiento. 0 completa todas las épocas que pediste. Con 30, si el mejor mAP fue en la época 23, para en la 53.',
  device: 'Qué tarjeta usa el entrenamiento. GPU 0 es la primera (casi siempre la NVIDIA dedicada). GPU 1 solo existe si tienes una segunda GPU. CPU es mucho más lento.',
  runName: 'Nombre corto para identificar este run en Resultados de modelos. Se le añade fecha y tipo automáticamente.'
};

const ADVANCED_FIELDS = [
  ['lr0', 'lr0', 0.000001, 1, 0.0001, 'Learning rate inicial: qué tan grandes son los pasos al aprender. 0.001 es un buen punto de partida. Más alto puede divergir; más bajo aprende despacio.'],
  ['lrf', 'lrf', 0.000001, 1, 0.001, 'Learning rate final, como fracción de lr0. Con cosine LR baja hasta lr0 × lrf. 0.01 deja un 1% del lr0 al final.'],
  ['momentum', 'Momentum', 0, 1, 0.001, 'Inercia del optimizador (sobre todo SGD). Ayuda a no atascarse. 0.937 es el valor habitual de YOLO.'],
  ['weightDecay', 'Weight decay', 0, 0.1, 0.0001, 'Penaliza pesos muy grandes para que el modelo no se sobreajuste. 0.0005 es el default de Ultralytics.'],
  ['warmupEpochs', 'Warmup', 0, 20, 0.5, 'Épocas al inicio con lr muy bajo que sube poco a poco. Evita un arranque inestable. 3 suele bastar.'],
  ['mosaic', 'Mosaic', 0, 1, 0.1, 'Probabilidad de pegar 4 imágenes en una. Enseña objetos a distintas escalas. 1.0 = siempre; 0 lo apaga.'],
  ['closeMosaic', 'Cerrar mosaic', 0, 50, 1, 'Últimas N épocas sin mosaic, para que afine con fotos reales. 10 es un valor típico.'],
  ['hsvH', 'HSV H', 0, 1, 0.005, 'Variación aleatoria del tono (color). 0.015 es suave. En estrés de caña a veces se deja en 0 para no cambiar el amarillo.'],
  ['hsvS', 'HSV S', 0, 1, 0.05, 'Variación de saturación. Hace el modelo más robusto a fotos más lavadas o más vivas.'],
  ['hsvV', 'HSV V', 0, 1, 0.05, 'Variación de brillo. Simula sol, sombra o exposición distinta del dron.'],
  ['fliplr', 'Flip LR', 0, 1, 0.05, 'Probabilidad de voltear la imagen de izquierda a derecha. 0.5 es habitual y no cambia el sentido de una mata.'],
  ['flipud', 'Flip UD', 0, 1, 0.05, 'Probabilidad de voltear de arriba abajo. En ortofotos suele ir bien (0.5); en fotos a nivel de suelo mejor 0.'],
  ['degrees', 'Rotación', 0, 45, 1, 'Grados máximos de rotación aleatoria. 0 no rota. Un poco (5–15) ayuda si las hileras no siempre están derechas.'],
  ['scale', 'Scale', 0, 1, 0.05, 'Cuánto puede acercar o alejar el recorte (0.5 = ±50%). Enseña plantas más cerca o más lejos.'],
  ['translate', 'Translate', 0, 0.5, 0.05, 'Desplaza la imagen en horizontal/vertical. 0.1 mueve hasta un 10% y evita que el objeto siempre quede al centro.'],
  ['erasing', 'Erasing', 0, 0.9, 0.05, 'Borra un parche al azar de la foto. Obliga al modelo a no depender de un solo detalle. 0.4 es el default; 0 lo apaga.'],
  ['seed', 'Seed', 0, 99999, 1, 'Semilla aleatoria. El mismo valor + mismos datos da un entrenamiento reproducible. 42 es la que usamos en estrés.'],
  ['workers', 'Workers', 0, 8, 1, 'Procesos que cargan imágenes. En Windows déjalo en 0; si no, YOLO a veces se cuelga o duplica procesos.']
];

const COSINE_HINT = 'Baja el learning rate en forma de curva suave en vez de un corte lineal. Suele dar un final de entrenamiento más estable.';

function InfoTip({ text }) {
  return (
    <span className="ct-info">
      <button type="button" className="ct-info-btn" aria-label="Qué significa este parámetro" onClick={(event) => event.preventDefault()}>
        <span className="material-icons">info</span>
      </button>
      <span className="ct-info-tip" role="tooltip">{text}</span>
    </span>
  );
}

function Field({ id, label, hint, children }) {
  return (
    <label className="ct-field" htmlFor={id}>
      <span className="ct-field-label">
        {label}
        {hint && <InfoTip text={hint} />}
      </span>
      {children}
    </label>
  );
}

export default function CustomTrainingView({ trainingEvent, onNavigate }) {
  const [folder, setFolder] = useState('');
  const [dataset, setDataset] = useState(null);
  const [form, setForm] = useState(INITIAL);
  const [advanced, setAdvanced] = useState(false);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [training, setTraining] = useState(null);
  const [pythonReady, setPythonReady] = useState(true);
  const [gpus, setGpus] = useState([]);
  const [elapsed, setElapsed] = useState(0);

  function patch(values) {
    setForm((current) => ({ ...current, ...values }));
  }

  function loadStatus() {
    getTrainingStatus()
      .then((data) => setTraining(data.training))
      .catch(() => {});
    getTrainingOptions()
      .then((data) => {
        setPythonReady(data.pythonReady !== false);
        setGpus(data.gpus || []);
      })
      .catch(() => {});
  }

  useEffect(() => { loadStatus(); }, []);

  useEffect(() => {
    if (!trainingEvent) return;
    setTraining(trainingEvent.status === 'idle' ? null : trainingEvent);
  }, [trainingEvent]);

  useEffect(() => {
    if (!training || (training.status !== 'running' && training.status !== 'starting')) return undefined;
    const tick = () => setElapsed(training.elapsedSeconds ?? 0);
    tick();
    const id = setInterval(() => {
      setElapsed((value) => value + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [training?.status, training?.startedAt]);

  useEffect(() => {
    if (training?.elapsedSeconds != null) setElapsed(training.elapsedSeconds);
  }, [training?.elapsedSeconds]);

  const running = training?.status === 'starting' || training?.status === 'running';
  const history = training?.history || [];
  const hardwareHistory = training?.hardwareHistory || [];

  const canTrain = Boolean(dataset?.ready) && !running && !busy && pythonReady;

  async function handleInspect(path) {
    const target = (path ?? folder).trim();
    if (!target) {
      setError('Elige la carpeta que te entregó Roboflow.');
      return;
    }
    setInspecting(true);
    setError('');
    try {
      const result = await inspectTrainingDataset(target);
      setFolder(result.folder);
      setDataset(result);
      if (training && training.status !== 'running' && training.status !== 'starting') {
        setTraining(null);
        dismissCustomTraining().catch(() => {});
      }
      patch({
        folder: result.folder,
        task: result.suggestedTask,
        runName: result.folder.split(/[/\\]/).filter(Boolean).at(-1) || ''
      });
    } catch (err) {
      setDataset(null);
      setError(err.message);
    } finally {
      setInspecting(false);
    }
  }

  async function handleStart() {
    setBusy(true);
    setError('');
    try {
      await startCustomTraining({ ...form, folder: dataset?.folder || folder });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDismiss() {
    setTraining(null);
    try {
      await dismissCustomTraining();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCancel() {
    if (!window.confirm('¿Cancelar el entrenamiento en curso?')) return;
    setBusy(true);
    try {
      await cancelCustomTraining();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const latest = history.at(-1);
  const hw = training?.hardware;
  const gpuSeries = useMemo(() => hardwareHistory.map((item) => item.gpuUtil ?? 0), [hardwareHistory]);
  const cpuSeries = useMemo(() => hardwareHistory.map((item) => item.cpu ?? 0), [hardwareHistory]);

  return (
    <section className="screen-main screen-main--full ct-screen">
      <header className="ct-header">
        <div>
          <p className="ct-kicker">Estudio de entrenamiento</p>
          <h2>Entrenar modelo</h2>
          <p>
            Elige la carpeta que te entrega Roboflow (con <code>data.yaml</code>), ajusta épocas, optimizador y si es caja o
            segmentación, y mira en vivo cómo aprende el modelo.
          </p>
        </div>
        <button type="button" className="ct-btn ct-btn--ghost" onClick={() => onNavigate('resultados_modelos')}>
          <span className="material-icons">insights</span>
          Resultados
        </button>
      </header>

      {!pythonReady && (
        <div className="ct-error">No se encontró el Python de entrenamiento. Revisa TRAINING_PYTHON o el entorno weeds-gpu.</div>
      )}
      {error && <div className="ct-error">{error}</div>}

      <div className="ct-layout">
        <div className="ct-col">
          <section className="ct-card">
            <h3>Dataset de Roboflow</h3>
            <div className="ct-path-row">
              <input
                value={folder}
                onChange={(event) => setFolder(event.target.value)}
                placeholder="C:\Users\...\dataset-roboflow"
                title={folder}
                disabled={running}
              />
              <button type="button" className="ct-btn" onClick={() => setBrowserOpen(true)} disabled={running}>
                <span className="material-icons">folder_open</span>
                Examinar
              </button>
              <button type="button" className="ct-btn ct-btn--accent" onClick={() => handleInspect()} disabled={running || inspecting}>
                <span className="material-icons">travel_explore</span>
                {inspecting ? 'Leyendo…' : 'Leer dataset'}
              </button>
            </div>
            {dataset && (
              <div className="ct-dataset">
                <div className="ct-chips">
                  <span className="ct-chip">{dataset.classes} clases</span>
                  <span className="ct-chip">{dataset.suggestedTask === 'segment' ? 'Máscaras' : 'Cajas'}</span>
                  {dataset.names.slice(0, 6).map((name) => <span key={name} className="ct-chip ct-chip--soft">{name}</span>)}
                </div>
                <div className="ct-splits">
                  {['train', 'valid', 'test'].map((key) => (
                    <article key={key}>
                      <strong>{dataset.splits[key].images}</strong>
                      <span>{key}</span>
                      <small>{dataset.splits[key].instances} etiquetas</small>
                    </article>
                  ))}
                </div>
                {dataset.warnings.map((warning) => <p key={warning} className="ct-warn">{warning}</p>)}
                {dataset.ready && <p className="ct-ok">Dataset listo para entrenar.</p>}
              </div>
            )}
          </section>

          <section className="ct-card">
            <h3>Parámetros</h3>
            <div className="ct-presets">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="ct-preset"
                  disabled={running}
                  onClick={() => patch(preset.values)}
                  title={preset.hint}
                >
                  <b>{preset.label}</b>
                  <small>{preset.hint}</small>
                </button>
              ))}
            </div>
            <div className="ct-grid">
              <Field id="ct-cat" label="Guardar como" hint={BASIC_HINTS.category}>
                <select id="ct-cat" value={form.category} disabled={running} onChange={(event) => patch({ category: event.target.value })}>
                  {CATEGORIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </Field>
              <Field id="ct-task" label="Tipo" hint={BASIC_HINTS.task}>
                <select id="ct-task" value={form.task} disabled={running} onChange={(event) => patch({ task: event.target.value })}>
                  <option value="detect">Bounding box</option>
                  <option value="segment">Segmentación</option>
                </select>
              </Field>
              <Field id="ct-size" label="Arquitectura" hint={BASIC_HINTS.size}>
                <select id="ct-size" value={form.size} disabled={running} onChange={(event) => patch({ size: event.target.value })}>
                  {SIZES.map((item) => <option key={item.id} value={item.id}>YOLOv8{item.id}{form.task === 'segment' ? '-seg' : ''}</option>)}
                </select>
              </Field>
              <Field id="ct-opt" label="Optimizador" hint={BASIC_HINTS.optimizer}>
                <select id="ct-opt" value={form.optimizer} disabled={running} onChange={(event) => patch({ optimizer: event.target.value })}>
                  {OPTIMIZERS.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </Field>
              <Field id="ct-ep" label="Épocas" hint={BASIC_HINTS.epochs}>
                <input id="ct-ep" type="number" min="1" max="1000" value={form.epochs} disabled={running} onChange={(event) => patch({ epochs: event.target.value })} />
              </Field>
              <Field id="ct-batch" label="Batch" hint={BASIC_HINTS.batch}>
                <input id="ct-batch" type="number" min="1" max="64" value={form.batch} disabled={running} onChange={(event) => patch({ batch: event.target.value })} />
              </Field>
              <Field id="ct-imgsz" label="Tamaño imagen" hint={BASIC_HINTS.imgsz}>
                <input id="ct-imgsz" type="number" min="256" max="1280" step="32" value={form.imgsz} disabled={running} onChange={(event) => patch({ imgsz: event.target.value })} />
              </Field>
              <Field id="ct-pat" label="Paciencia" hint={BASIC_HINTS.patience}>
                <input id="ct-pat" type="number" min="0" max="200" value={form.patience} disabled={running} onChange={(event) => patch({ patience: event.target.value })} />
              </Field>
              <Field id="ct-dev" label="Dispositivo" hint={BASIC_HINTS.device}>
                <select id="ct-dev" value={form.device} disabled={running} onChange={(event) => patch({ device: event.target.value })}>
                  {(gpus.length ? gpus : [{ index: '0', name: 'Primera GPU', memTotal: 0 }]).map((gpu) => (
                    <option key={gpu.index} value={gpu.index}>
                      GPU {gpu.index}
                      {gpu.name ? ` · ${gpu.name}` : ''}
                      {gpu.memTotal ? ` (${gpu.memTotal >= 1024 ? `${(gpu.memTotal / 1024).toFixed(0)} GB` : `${gpu.memTotal} MB`})` : ''}
                    </option>
                  ))}
                  <option value="cpu">CPU (mucho más lento)</option>
                </select>
              </Field>
              <Field id="ct-name" label="Nombre del run" hint={BASIC_HINTS.runName}>
                <input id="ct-name" value={form.runName} disabled={running} onChange={(event) => patch({ runName: event.target.value })} />
              </Field>
            </div>
            {gpus.length <= 1 && (
              <p className="ct-device-note">
                En este equipo {gpus[0]?.name ? `la única GPU es la 0 (${gpus[0].name})` : 'GPU 0 es la primera (y normalmente la única) tarjeta NVIDIA'}.
                GPU 1 solo aparece si hay una segunda gráfica. Déjalo en GPU 0.
              </p>
            )}
            <button type="button" className="ct-link" onClick={() => setAdvanced((value) => !value)}>
              {advanced ? 'Ocultar avanzado' : 'Mostrar hiperparámetros'}
            </button>
            {advanced && (
              <div className="ct-grid">
                {ADVANCED_FIELDS.map(([key, label, min, max, step, hint]) => (
                  <Field key={key} id={`ct-${key}`} label={label} hint={hint}>
                    <input
                      id={`ct-${key}`}
                      type="number"
                      min={min}
                      max={max}
                      step={step}
                      value={form[key]}
                      disabled={running}
                      onChange={(event) => patch({ [key]: event.target.value })}
                    />
                  </Field>
                ))}
                <label className="ct-check">
                  <input type="checkbox" checked={form.cosLr} disabled={running} onChange={(event) => patch({ cosLr: event.target.checked })} />
                  Cosine LR
                  <InfoTip text={COSINE_HINT} />
                </label>
              </div>
            )}
            <div className="ct-actions">
              <button type="button" className="ct-btn ct-btn--cta" disabled={!canTrain} onClick={handleStart}>
                <span className="material-icons">rocket_launch</span>
                Entrenar ahora
              </button>
              {running && (
                <button type="button" className="ct-btn ct-btn--danger" disabled={busy} onClick={handleCancel}>
                  Cancelar
                </button>
              )}
            </div>
          </section>
        </div>

        <div className="ct-col">
          <section className={`ct-card ct-live ct-live--${training?.status || 'idle'}`}>
            <div className="ct-live-head">
              <div>
                <h3>
                  {!training && 'Listo para lanzar'}
                  {training?.status === 'starting' && 'Arrancando'}
                  {training?.status === 'running' && `Época ${training.epoch || 0} de ${training.total}`}
                  {training?.status === 'completed' && 'Entrenamiento terminado'}
                  {training?.status === 'error' && 'Falló el entrenamiento'}
                  {training?.status === 'cancelled' && 'Cancelado'}
                </h3>
                <p>{training?.message || 'Cuando lances el job, aquí verás métricas, ETA y el pulso de la máquina.'}</p>
              </div>
              <div className="ct-live-tools">
                {training?.run && <code>{training.run}</code>}
                {training && !running && (
                  <button type="button" className="ct-icon-btn" onClick={handleDismiss} aria-label="Cerrar este resultado">
                    <span className="material-icons">close</span>
                  </button>
                )}
              </div>
            </div>

            <div className="ct-clocks">
              <article>
                <span>Transcurrido</span>
                <strong>{formatDuration(elapsed)}</strong>
              </article>
              <article>
                <span>ETA</span>
                <strong>{formatDuration(training?.etaSeconds)}</strong>
              </article>
              <article>
                <span>Época</span>
                <strong>{training?.epoch || 0}<small>/{training?.total || form.epochs}</small></strong>
              </article>
            </div>

            {(running || training?.status === 'completed') && (
              <>
                <ProgressBar current={training.epoch || 0} total={training.total} label="Progreso de épocas" />
                {running && training.batchTotal > 0 && (
                  <ProgressBar current={training.batch || 0} total={training.batchTotal} label="Batches de esta época" />
                )}
              </>
            )}

            <div className="ct-hw">
              <Gauge value={hw?.gpuUtil} label={hw?.gpuName || 'GPU'} tone="cta" />
              <Gauge value={hw?.cpu} label="CPU" tone="info" />
              <div className="ct-hw-bars">
                <UsageBar used={hw?.gpuMemUsed} total={hw?.gpuMemTotal} label={hw?.gpuTemp ? `VRAM · ${hw.gpuTemp}°C` : 'VRAM'} />
                <UsageBar used={hw?.ramUsed} total={hw?.ramTotal} label="RAM" />
                <div className="ct-sparks">
                  <div>
                    <span>GPU</span>
                    <Sparkline values={gpuSeries} color="var(--color-cta)" />
                  </div>
                  <div>
                    <span>CPU</span>
                    <Sparkline values={cpuSeries} color="var(--color-info)" />
                  </div>
                </div>
              </div>
            </div>

            {(latest || training?.final) && (
              <div className="ct-metrics">
                <Metric label="mAP50" value={(training?.final || latest)?.mAP50} />
                <Metric label="mAP50-95" value={(training?.final || latest)?.mAP50_95} />
                <Metric label="Precisión" value={(training?.final || latest)?.precision} />
                <Metric label="Recall" value={(training?.final || latest)?.recall} />
              </div>
            )}
            {training?.finalTest && (
              <div className="ct-metrics">
                <span className="ct-metric-title">Test</span>
                <Metric label="mAP50" value={training.finalTest.mAP50} />
                <Metric label="mAP50-95" value={training.finalTest.mAP50_95} />
              </div>
            )}

            {history.length > 1 && (
              <>
                <LineChart
                  title="Validación"
                  x={history.map((item) => item.epoch)}
                  yMax={1}
                  series={[
                    { label: 'mAP50', color: '#f59e0b', values: history.map((item) => item.mAP50) },
                    { label: 'mAP50-95', color: '#1fbf8b', values: history.map((item) => item.mAP50_95) },
                    { label: 'Precisión', color: '#56a5ff', values: history.map((item) => item.precision) },
                    { label: 'Recall', color: '#f87171', values: history.map((item) => item.recall) }
                  ]}
                />
                <LineChart
                  title="Pérdidas"
                  x={history.map((item) => item.epoch)}
                  series={[
                    { label: 'box train', color: '#56a5ff', values: history.map((item) => item.boxLoss) },
                    { label: 'cls train', color: '#c084fc', values: history.map((item) => item.clsLoss) },
                    { label: 'box val', color: '#1fbf8b', values: history.map((item) => item.valBoxLoss) }
                  ]}
                />
              </>
            )}

            {training?.status === 'completed' && (
              <button type="button" className="ct-btn ct-btn--ghost" onClick={() => onNavigate('resultados_modelos')}>
                Ver este run en Resultados
              </button>
            )}
          </section>
        </div>
      </div>

      <FolderBrowser
        open={browserOpen}
        startPath={folder}
        onClose={() => setBrowserOpen(false)}
        onPick={(path) => {
          setFolder(path);
          handleInspect(path);
        }}
      />
    </section>
  );
}
