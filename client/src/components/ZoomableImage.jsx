import { useCallback, useEffect, useRef, useState } from 'react';
import './ZoomableImage.css';

const MIN_SCALE = 1;
const MAX_SCALE = 8;

/* Imagen con zoom (rueda / botones) y desplazamiento (arrastre). */
export default function ZoomableImage({ src, alt, fallback = null, fit = 'cover' }) {
  const containerRef = useRef(null);
  const stateRef = useRef({ scale: 1, x: 0, y: 0 });
  const dragRef = useRef(null);
  const imgRef = useRef(null);
  const [error, setError] = useState(false);
  const [scaleLabel, setScaleLabel] = useState(1);

  useEffect(() => { setError(false); reset(); }, [src]); // eslint-disable-line react-hooks/exhaustive-deps

  const apply = useCallback(() => {
    const { scale, x, y } = stateRef.current;
    if (imgRef.current) {
      imgRef.current.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    }
  }, []);

  const clampOffset = useCallback(() => {
    const c = containerRef.current;
    if (!c) return;
    const { scale } = stateRef.current;
    const w = c.clientWidth;
    const h = c.clientHeight;
    const maxX = (w * (scale - 1)) / 2;
    const maxY = (h * (scale - 1)) / 2;
    stateRef.current.x = Math.min(maxX, Math.max(-maxX, stateRef.current.x));
    stateRef.current.y = Math.min(maxY, Math.max(-maxY, stateRef.current.y));
  }, []);

  function reset() {
    stateRef.current = { scale: 1, x: 0, y: 0 };
    setScaleLabel(1);
    apply();
  }

  const zoomTo = useCallback((nextScale, cx, cy) => {
    const c = containerRef.current;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const s = stateRef.current;
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale));
    // Punto del cursor respecto al centro del contenedor.
    const px = (cx ?? rect.left + rect.width / 2) - rect.left - rect.width / 2;
    const py = (cy ?? rect.top + rect.height / 2) - rect.top - rect.height / 2;
    const ratio = clamped / s.scale;
    s.x = px - (px - s.x) * ratio;
    s.y = py - (py - s.y) * ratio;
    s.scale = clamped;
    if (clamped === 1) { s.x = 0; s.y = 0; }
    clampOffset();
    apply();
    setScaleLabel(clamped);
  }, [apply, clampOffset]);

  function onWheel(e) {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
    zoomTo(stateRef.current.scale * factor, e.clientX, e.clientY);
  }

  function onPointerDown(e) {
    if (stateRef.current.scale <= 1) return;
    dragRef.current = { startX: e.clientX, startY: e.clientY, ox: stateRef.current.x, oy: stateRef.current.y };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e) {
    if (!dragRef.current) return;
    stateRef.current.x = dragRef.current.ox + (e.clientX - dragRef.current.startX);
    stateRef.current.y = dragRef.current.oy + (e.clientY - dragRef.current.startY);
    clampOffset();
    apply();
  }

  function onPointerUp(e) {
    dragRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  }

  if (error && fallback) return fallback;

  return (
    <div
      className={`zi ${scaleLabel > 1 ? 'zoomed' : ''}`}
      ref={containerRef}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      onDoubleClick={() => (scaleLabel > 1 ? reset() : zoomTo(2))}
    >
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading="lazy"
        className={fit === 'contain' ? 'zi-fit-contain' : undefined}
        draggable={false}
        onError={() => setError(true)}
      />
      <div className="zi-controls" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => zoomTo(stateRef.current.scale * 1.4)} title="Acercar">+</button>
        <button type="button" onClick={() => zoomTo(stateRef.current.scale / 1.4)} title="Alejar">−</button>
        <button type="button" onClick={reset} title="Restablecer">⟲</button>
      </div>
      {scaleLabel > 1 && <span className="zi-badge">{scaleLabel.toFixed(1)}×</span>}
    </div>
  );
}
