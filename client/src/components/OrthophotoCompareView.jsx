import { useCallback, useEffect, useRef, useState } from 'react';
import './OrthophotoCompareView.css';

const MIN_SCALE = 1;
const MAX_SCALE = 8;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function preventNativeDrag(e) {
  e.preventDefault();
  e.stopPropagation();
}

export default function OrthophotoCompareView({
  topImageUrl,
  bottomImageUrl,
  topLabel = 'Resultado',
  bottomLabel = 'Ortomosaico',
  topPlaceholder = 'Sin resultado de detección.',
}) {
  const [transform, setTransform] = useState({ scale: 1, x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragging = useRef(false);
  const lastPointer = useRef({ x: 0, y: 0 });
  const viewportRefs = useRef([]);

  const resetTransform = useCallback(() => {
    setTransform({ scale: 1, x: 0, y: 0 });
  }, []);

  useEffect(() => {
    resetTransform();
  }, [topImageUrl, bottomImageUrl, resetTransform]);

  const applyZoom = useCallback((delta) => {
    setTransform((prev) => ({
      ...prev,
      scale: clamp(prev.scale + delta * prev.scale, MIN_SCALE, MAX_SCALE),
    }));
  }, []);

  useEffect(() => {
    const onWheel = (e) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.12 : 0.12;
      applyZoom(delta);
    };

    const nodes = viewportRefs.current.filter(Boolean);
    nodes.forEach((node) => node.addEventListener('wheel', onWheel, { passive: false }));

    return () => {
      nodes.forEach((node) => node.removeEventListener('wheel', onWheel));
    };
  }, [topImageUrl, bottomImageUrl, applyZoom]);

  const handlePointerDown = useCallback((e) => {
    if (e.button !== 0) return;
    preventNativeDrag(e);
    dragging.current = true;
    setIsDragging(true);
    lastPointer.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  }, []);

  const handlePointerMove = useCallback((e) => {
    if (!dragging.current) return;
    e.preventDefault();
    const dx = e.clientX - lastPointer.current.x;
    const dy = e.clientY - lastPointer.current.y;
    lastPointer.current = { x: e.clientX, y: e.clientY };
    setTransform((prev) => ({
      ...prev,
      x: prev.x + dx,
      y: prev.y + dy,
    }));
  }, []);

  const endDrag = useCallback((e) => {
    if (!dragging.current) return;
    dragging.current = false;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }, []);

  const transformStyle = {
    transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
  };

  function renderPanel(label, imageUrl, placeholder, index) {
    const interactive = Boolean(imageUrl);
    const viewportClass = [
      'ortho-compare-viewport',
      interactive && isDragging ? 'ortho-compare-viewport--dragging' : '',
      interactive ? 'ortho-compare-viewport--interactive' : '',
    ].filter(Boolean).join(' ');

    return (
      <div className="ortho-compare-panel">
        <div className="ortho-compare-label">{label}</div>
        <div
          ref={(el) => { viewportRefs.current[index] = el; }}
          className={viewportClass}
          onPointerDown={interactive ? handlePointerDown : undefined}
          onPointerMove={handlePointerMove}
          onPointerUp={interactive ? endDrag : undefined}
          onPointerCancel={interactive ? endDrag : undefined}
          onDoubleClick={interactive ? resetTransform : undefined}
          onDragStart={preventNativeDrag}
          onMouseDown={interactive ? preventNativeDrag : undefined}
        >
          {imageUrl ? (
            <div className="ortho-compare-stage" style={transformStyle}>
              <img
                src={imageUrl}
                alt={label}
                draggable={false}
                onDragStart={preventNativeDrag}
              />
            </div>
          ) : (
            <div className="ortho-compare-placeholder">{placeholder}</div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`ortho-compare${isDragging ? ' ortho-compare--dragging' : ''}`}
      onDragStart={preventNativeDrag}
    >
      <div className="ortho-compare-toolbar">
        <span className="ortho-compare-hint">
          Arrastra para mover · Rueda para zoom · Doble clic para restablecer
        </span>
        <button type="button" className="ortho-compare-reset" onClick={resetTransform}>
          Restablecer vista
        </button>
      </div>
      {renderPanel(topLabel, topImageUrl, topPlaceholder, 0)}
      <div className="ortho-compare-divider" />
      {renderPanel(bottomLabel, bottomImageUrl, 'Ortomosaico no disponible.', 1)}
    </div>
  );
}
