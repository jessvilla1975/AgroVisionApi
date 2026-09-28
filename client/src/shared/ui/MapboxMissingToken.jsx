import './MapboxMissingToken.css';

export default function MapboxMissingToken({ title = 'Mapa Mapbox' }) {
  return (
    <div className="mapbox-missing-token" role="status">
      <p className="mapbox-missing-token-title">{title}</p>
      <p>
        Configura <code>VITE_MAPBOX_TOKEN</code> en <code>client/.env</code> o en la raíz del
        repositorio y reinicia el servidor de desarrollo.
      </p>
    </div>
  );
}
