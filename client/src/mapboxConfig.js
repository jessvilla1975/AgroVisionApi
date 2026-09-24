/**
 * Token y estilos Mapbox GL (mapbox://). Sin Leaflet.
 * @see https://docs.mapbox.com/mapbox-gl-js/guides/
 */

export function readMapboxToken() {
  let t = import.meta.env.VITE_MAPBOX_TOKEN;
  if (t == null || typeof t !== 'string') return '';
  t = t.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    t = t.slice(1, -1).trim();
  }
  return t;
}

function toStyleUrl(style) {
  const s = String(style).trim();
  if (!s) return 'mapbox://styles/mapbox/streets-v12';
  if (s.startsWith('mapbox://')) return s;
  if (s.includes('/')) return `mapbox://styles/${s}`;
  return `mapbox://styles/mapbox/${s}`;
}

/** Vista Proyectos (satélite). */
export function getMapboxStyleUrlSatellite() {
  if (!readMapboxToken()) return null;
  const id = import.meta.env.VITE_MAPBOX_SATELLITE_STYLE?.trim() || 'satellite-v9';
  return toStyleUrl(id);
}

/** Vista Generar ortomosaico — mapa base callejero Mapbox. */
export function getMapboxStyleUrlStreets() {
  if (!readMapboxToken()) return null;
  const id = import.meta.env.VITE_MAPBOX_STYLE?.trim() || 'streets-v12';
  return toStyleUrl(id);
}
