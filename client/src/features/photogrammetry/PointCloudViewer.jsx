import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import './PointCloudViewer.css';

function parseSampleBuffer(arrayBuffer) {
  const dv = new DataView(arrayBuffer);
  const count = dv.getUint32(0, true);
  if (count <= 0 || count > 500_000) {
    throw new Error('Muestra de nube inválida');
  }
  const posByteLen = count * 3 * 4;
  const colByteLen = count * 3 * 4;
  const expected = 4 + posByteLen + colByteLen;
  if (arrayBuffer.byteLength < expected) {
    throw new Error('Datos incompletos');
  }
  const posStart = 4;
  const colStart = 4 + posByteLen;
  const positions = new Float32Array(arrayBuffer.slice(posStart, posStart + posByteLen));
  const colors = new Float32Array(arrayBuffer.slice(colStart, colStart + colByteLen));
  const tail = 4 + posByteLen + colByteLen;
  let zMin = null;
  let zMax = null;
  if (arrayBuffer.byteLength >= tail + 16) {
    zMin = dv.getFloat64(tail, true);
    zMax = dv.getFloat64(tail + 8, true);
  }
  return { count, positions, colors, zMin, zMax };
}

function formatElevation(m) {
  if (m == null || Number.isNaN(m)) return '—';
  const abs = Math.abs(m);
  const digits = abs >= 1000 ? 1 : abs >= 100 ? 2 : 3;
  return m.toFixed(digits);
}

export default function PointCloudViewer({ apiBase, project, refreshKey }) {
  const wrapRef = useRef(null);
  const [status, setStatus] = useState({ kind: 'loading', message: '' });
  const [legend, setLegend] = useState(null);

  useEffect(() => {
    if (!project) return undefined;

    const wrap = wrapRef.current;
    if (!wrap) return undefined;

    let disposed = false;
    let renderer;
    let scene;
    let camera;
    let controls;
    let raf = 0;
    let resizeObserver;
    const onResize = () => {
      if (!wrap || !renderer || !camera) return;
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (w < 2 || h < 2) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    const ac = new AbortController();
    setStatus({ kind: 'loading', message: '' });
    setLegend(null);

    const url = `${apiBase}/projects/${project}/pointcloud/sample?t=${encodeURIComponent(refreshKey || '')}`;

    (async () => {
      try {
        const response = await fetch(url, { signal: ac.signal });
        const ct = response.headers.get('content-type') || '';
        if (!response.ok) {
          let msg = 'No se pudo cargar la nube de puntos';
          if (ct.includes('application/json')) {
            try {
              const j = await response.json();
              if (j?.error) msg = j.error;
            } catch { /* ignore */ }
          }
          throw new Error(msg);
        }
        const buf = await response.arrayBuffer();
        if (disposed) return;

        const { positions, colors, count, zMin, zMax } = parseSampleBuffer(buf);
        if (!disposed) {
          setLegend({ pointCount: count, zMin, zMax });
        }

        const width = wrap.clientWidth || 640;
        const height = wrap.clientHeight || 480;

        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x0a0a0c);

        camera = new THREE.PerspectiveCamera(55, width / height, 0.01, 1e9);
        camera.position.set(1, 1, 1);

        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height, false);
        wrap.appendChild(renderer.domElement);

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions.slice(), 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors.slice(), 3));

        const material = new THREE.PointsMaterial({
          size: 1.35,
          vertexColors: true,
          sizeAttenuation: true,
          transparent: true,
          opacity: 0.95,
          depthWrite: true,
        });
        const points = new THREE.Points(geometry, material);
        scene.add(points);

        geometry.computeBoundingBox();
        const box = geometry.boundingBox;
        const center = new THREE.Vector3();
        box.getCenter(center);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z, 1e-3);

        geometry.translate(-center.x, -center.y, -center.z);

        const dist = maxDim * 2.2;
        camera.position.set(dist * 0.55, dist * 0.45, dist * 0.65);
        camera.near = maxDim * 1e-4;
        camera.far = maxDim * 50;
        camera.updateProjectionMatrix();

        controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.06;
        controls.target.set(0, 0, 0);
        controls.minDistance = maxDim * 0.05;
        controls.maxDistance = maxDim * 8;
        controls.update();

        scene.add(new THREE.AmbientLight(0xffffff, 0.35));
        const dir = new THREE.DirectionalLight(0xffffff, 0.55);
        dir.position.set(1, 2, 1);
        scene.add(dir);

        window.addEventListener('resize', onResize);
        resizeObserver = new ResizeObserver(onResize);
        resizeObserver.observe(wrap);

        const loop = () => {
          if (disposed) return;
          raf = requestAnimationFrame(loop);
          controls.update();
          renderer.render(scene, camera);
        };
        loop();

        if (!disposed) setStatus({ kind: 'ready', message: '' });
      } catch (err) {
        if (disposed || err.name === 'AbortError') return;
        setLegend(null);
        setStatus({ kind: 'error', message: err.message || 'Error al cargar' });
      }
    })();

    return () => {
      disposed = true;
      setLegend(null);
      ac.abort();
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      if (resizeObserver) resizeObserver.disconnect();
      if (controls) controls.dispose();
      if (renderer) {
        renderer.dispose();
        if (renderer.domElement?.parentNode) {
          renderer.domElement.parentNode.removeChild(renderer.domElement);
        }
      }
      if (scene) {
        scene.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
            else obj.material.dispose();
          }
        });
      }
    };
  }, [apiBase, project, refreshKey]);

  return (
    <div className="pointcloud-viewer-root">
      <div ref={wrapRef} className="pointcloud-viewer-canvas-wrap" />
      {status.kind === 'loading' && (
        <div className="pointcloud-viewer-overlay">Cargando visor 3D…</div>
      )}
      {status.kind === 'error' && (
        <div className="pointcloud-viewer-overlay pointcloud-viewer-error">{status.message}</div>
      )}
      {status.kind === 'ready' && legend && (
        <aside className="pointcloud-legend" aria-label="Leyenda de color por elevación">
          <h4 className="pointcloud-legend-title">Color y elevación</h4>
          <p className="pointcloud-legend-text">
            Cada punto se colorea según su altura respecto al terreno: la escala va del
            {' '}<strong>violeta oscuro y azul</strong> (zonas más bajas) al{' '}
            <strong>verde y amarillo</strong> (zonas más altas).
          </p>
          {legend.zMin != null && legend.zMax != null && (
            <p className="pointcloud-legend-z">
              Cotas en esta muestra:{' '}
              <strong>{formatElevation(legend.zMin)}</strong>
              {' m → '}
              <strong>{formatElevation(legend.zMax)}</strong>
              {' m'}
            </p>
          )}
          <div className="pointcloud-legend-scale" aria-hidden="true">
            <span className="pointcloud-legend-scale-low">Bajo</span>
            <div className="pointcloud-legend-gradient" />
            <span className="pointcloud-legend-scale-high">Alto</span>
          </div>
        </aside>
      )}
      {status.kind === 'ready' && (
        <div className="pointcloud-viewer-hint">
          Clic izquierdo: rotar · rueda: zoom · clic derecho: desplazar
        </div>
      )}
    </div>
  );
}
