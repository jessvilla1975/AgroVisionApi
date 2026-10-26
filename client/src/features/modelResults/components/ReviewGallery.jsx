import { useEffect, useMemo, useState } from 'react';
import ImageLightbox from '../../../shared/ui/ImageLightbox';
import { cancelModelReview, getModelReview, modelRunFileUrl, startModelReview } from '../api/modelResultsApi';

const FILTERS = [
  { id: 'todas', label: 'Todas' },
  { id: 'aciertos', label: 'Aciertos' },
  { id: 'no_vistas', label: 'No vistas' },
  { id: 'falsos', label: 'Falsos positivos' }
];

const SPLITS = [
  { id: 'all', label: 'Todos los splits' },
  { id: 'valid', label: 'Valid' },
  { id: 'train', label: 'Train' },
  { id: 'test', label: 'Test' }
];

function countFor(summary, filter) {
  if (!summary) return 0;
  if (filter === 'todas') return summary.images;
  if (filter === 'aciertos') return summary.withAciertos;
  if (filter === 'no_vistas') return summary.withNoVistas;
  return summary.withFalsos;
}

export default function ReviewGallery({ run }) {
  const [review, setReview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('todas');
  const [split, setSplit] = useState('all');
  const [open, setOpen] = useState(null);

  function load() {
    getModelReview(run)
      .then((data) => {
        setReview(data);
        setError('');
      })
      .catch((err) => setError(err.message));
  }

  useEffect(() => {
    setReview(null);
    setFilter('todas');
    setSplit('all');
    setOpen(null);
    load();
  }, [run.id]);

  useEffect(() => {
    const generating = review?.generating;
    if (!generating || (generating.status !== 'starting' && generating.status !== 'running')) return undefined;
    const id = setInterval(load, 2500);
    return () => clearInterval(id);
  }, [review?.generating?.status, run.id]);

  const images = useMemo(() => {
    return (review?.images || []).filter((image) => {
      if (split !== 'all' && image.split !== split) return false;
      if (filter === 'todas') return true;
      return image.kinds.includes(filter);
    });
  }, [review, filter, split]);

  const generating = review?.generating;
  const running = generating?.status === 'starting' || generating?.status === 'running';

  async function handleGenerate() {
    setBusy(true);
    setError('');
    try {
      await startModelReview(run);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    setBusy(true);
    try {
      await cancelModelReview();
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mr-review">
      <header className="mr-review-head">
        <div>
          <h4>Revisión de predicciones</h4>
          <p className="mr-muted">
            Verde = acierto. Naranja = etiqueta que el modelo no vio. Rojo = detección sin etiqueta (falso positivo).
          </p>
        </div>
        <div className="mr-review-actions">
          {running ? (
            <button type="button" className="mr-link" onClick={handleCancel} disabled={busy}>Cancelar</button>
          ) : (
            <button
              type="button"
              className="mr-link"
              onClick={handleGenerate}
              disabled={busy || !review?.canGenerate}
              title={review?.canGenerate ? 'Genera o actualiza las imágenes de revisión' : 'Este run no tiene dataset o best.pt'}
            >
              {review?.summary?.exists ? 'Volver a revisar' : 'Generar revisión'}
            </button>
          )}
        </div>
      </header>

      {error && <div className="mr-error">{error}</div>}
      {running && (
        <p className="mr-muted">
          {generating.message} {generating.total ? `(${generating.current || 0}/${generating.total})` : ''}
        </p>
      )}

      {review?.summary?.exists && (
        <>
          <div className="mr-review-kpis">
            <span>Aciertos <b>{review.summary.aciertos}</b></span>
            <span>No vistas <b>{review.summary.noVistas}</b></span>
            <span>Falsos <b>{review.summary.falsos}</b></span>
            <span>Fotos <b>{review.summary.images}</b></span>
          </div>
          <div className="mr-review-filters">
            <div className="mr-tabs" role="tablist">
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={filter === item.id ? 'active' : ''}
                  onClick={() => setFilter(item.id)}
                >
                  {item.label} ({countFor(review.summary, item.id)})
                </button>
              ))}
            </div>
            <select value={split} onChange={(event) => setSplit(event.target.value)}>
              {SPLITS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </div>
          <div className="mr-review-grid">
            {images.map((image) => (
              <button
                key={image.image}
                type="button"
                className="mr-review-card"
                onClick={() => setOpen(image)}
              >
                <img src={modelRunFileUrl(run, `revision_etiquetas/${image.image}`)} alt={image.name} loading="lazy" />
                <span className="mr-review-name">{image.name}</span>
                <span className="mr-review-meta">
                  {image.split} · {image.aciertos} aciertos · {image.noVistas} no vistas · {image.falsos} falsos
                </span>
              </button>
            ))}
            {!images.length && <p className="mr-muted">No hay fotos en este filtro.</p>}
          </div>
        </>
      )}

      {review && !review.summary.exists && !running && (
        <p className="mr-muted">
          Este entrenamiento aún no tiene revisión visual. Pulsa «Generar revisión» para que el modelo marque aciertos, no vistas y falsos en cada foto.
        </p>
      )}

      {open && (
        <ImageLightbox
          src={modelRunFileUrl(run, `revision_etiquetas/${open.image}`)}
          title={`${open.name} · ${open.split} · ${open.aciertos} aciertos · ${open.noVistas} no vistas · ${open.falsos} falsos`}
          downloadName={open.image.split('/').pop()}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}
