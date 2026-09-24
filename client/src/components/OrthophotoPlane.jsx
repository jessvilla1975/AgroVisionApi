import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Map, { Layer, NavigationControl, Source } from 'react-map-gl/mapbox';
import { readMapboxToken, getMapboxStyleUrlStreets } from '../mapboxConfig';
import MapboxMissingToken from './MapboxMissingToken';
import './OrthophotoPlane.css';

/** bounds: [[minLat, minLon], [maxLat, maxLon]] (como en el API del servidor). */
function boundsToImageCoordinates(bounds) {
  const [[minLat, minLon], [maxLat, maxLon]] = bounds;
  return [
    [minLon, maxLat],
    [maxLon, maxLat],
    [maxLon, minLat],
    [minLon, minLat],
  ];
}

export default function OrthophotoPlane({
  imageUrl,
  bounds,
  detectionBoxes = [],
  detectionPolygons = [],
  cellsGeoJson = null
}) {
  const token = readMapboxToken();
  const mapStyle = getMapboxStyleUrlStreets();
  const mapRef = useRef(null);
  const containerRef = useRef(null);
  const [imageOk, setImageOk] = useState(false);

  const coordinates = useMemo(
    () => (bounds ? boundsToImageCoordinates(bounds) : null),
    [bounds]
  );

  const initialViewState = useMemo(() => {
    if (!bounds) return { longitude: -74.1, latitude: 4.6, zoom: 6 };
    const [[minLat, minLon], [maxLat, maxLon]] = bounds;
    return {
      bounds: [
        [minLon, minLat],
        [maxLon, maxLat],
      ],
      fitBoundsOptions: { padding: 24, maxZoom: 21 },
    };
  }, [bounds]);

  const detectionGeoJson = useMemo(() => {
    if (!detectionBoxes.length && !detectionPolygons.length) return null;
    const boxFeatures = detectionBoxes.map((item, idx) => {
      const coords = Array.isArray(item) ? item : item.bounds;
      return {
        type: 'Feature',
        properties: {
          id: `box-${idx}`,
          color: item.color || '#e6194b',
          className: item.className || ''
        },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [coords[0], coords[3]],
            [coords[2], coords[3]],
            [coords[2], coords[1]],
            [coords[0], coords[1]],
            [coords[0], coords[3]],
          ]],
        },
      };
    });
    const polygonFeatures = detectionPolygons
      .filter((item) => item.points?.length >= 3)
      .map((item, idx) => ({
        type: 'Feature',
        properties: {
          id: `mask-${idx}`,
          color: item.color || '#e6194b',
          className: item.className || ''
        },
        geometry: {
          type: 'Polygon',
          coordinates: [[...item.points, item.points[0]]]
        }
      }));
    return {
      type: 'FeatureCollection',
      features: [...boxFeatures, ...polygonFeatures],
    };
  }, [detectionBoxes, detectionPolygons]);

  const fitOrtho = useCallback(() => {
    const map = mapRef.current?.getMap();
    if (!map || !bounds) return;
    const [[minLat, minLon], [maxLat, maxLon]] = bounds;
    map.fitBounds(
      [
        [minLon, minLat],
        [maxLon, maxLat],
      ],
      { padding: 24, maxZoom: 21 }
    );
  }, [bounds]);

  useEffect(() => {
    setImageOk(false);
  }, [imageUrl]);

  useEffect(() => {
    fitOrtho();
  }, [fitOrtho]);

  /* Mapbox GL no detecta cambios de tamaño del contenedor por su cuenta
     (p. ej. cuando aparece la barra de estadísticas debajo del mapa al
     terminar una detección). Observamos el contenedor y forzamos resize
     + reencuadre para que el ortomosaico se vea completo sin refrescar. */
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;

    const observer = new ResizeObserver(() => {
      const map = mapRef.current?.getMap();
      if (!map) return;
      map.resize();
      fitOrtho();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [fitOrtho]);

  const handleMapLoad = useCallback(() => {
    const map = mapRef.current?.getMap();
    if (!map) return;
    // Resize first so the canvas picks up the real container dimensions,
    // then center on the orthophoto bounds.
    requestAnimationFrame(() => {
      map.resize();
      fitOrtho();
    });
  }, [fitOrtho]);

  if (!token || !mapStyle) {
    return <MapboxMissingToken title="Ortomosaico sobre mapa base" />;
  }

  return (
    <div className="orthophoto-plane" ref={containerRef}>
      <Map
        ref={mapRef}
        mapboxAccessToken={token}
        mapStyle={mapStyle}
        initialViewState={initialViewState}
        style={{ width: '100%', height: '100%' }}
        className="orthophoto-map"
        minZoom={3}
        maxZoom={22}
        onLoad={handleMapLoad}
      >
        <NavigationControl position="top-right" showCompass={false} />
        {/* Overlays must be added FIRST so the raster goes below them */}
        {cellsGeoJson && (
          <Source id="despoblacion-cells" type="geojson" data={cellsGeoJson}>
            <Layer
              id="despoblacion-cells-fill"
              type="fill"
              paint={{
                'fill-color': [
                  'match',
                  ['get', 'level'],
                  1, '#34c759',
                  2, '#ffcc00',
                  3, '#ff3b30',
                  '#999999',
                ],
                'fill-opacity': 0.5,
              }}
            />
            <Layer
              id="despoblacion-cells-outline"
              type="line"
              paint={{
                'line-color': [
                  'match',
                  ['get', 'level'],
                  1, '#1e8e3e',
                  2, '#c79a00',
                  3, '#c1271d',
                  '#666666',
                ],
                'line-width': 0.5,
                'line-opacity': 0.6,
              }}
            />
          </Source>
        )}
        {/* Detection boxes must be added FIRST so raster goes below them */}
        {detectionGeoJson && (
          <Source id="stones-detections" type="geojson" data={detectionGeoJson}>
            <Layer
              id="stones-detections-fill"
              type="fill"
              paint={{
                'fill-color': ['get', 'color'],
                'fill-opacity': 0.42,
              }}
            />
            <Layer
              id="stones-detections-outline"
              type="line"
              paint={{
                'line-color': ['get', 'color'],
                'line-width': 2,
                'line-opacity': 1,
              }}
            />
            <Layer
              id="model-detections-labels"
              type="symbol"
              layout={{
                'text-field': ['get', 'className'],
                'text-size': 12,
                'text-allow-overlap': false,
              }}
              paint={{
                'text-color': '#ffffff',
                'text-halo-color': ['get', 'color'],
                'text-halo-width': 2,
              }}
            />
          </Source>
        )}
        {imageOk && coordinates && (
          <Source id="ortho-raster" type="image" url={imageUrl} coordinates={coordinates}>
            <Layer
              id="ortho-raster-layer"
              type="raster"
              beforeId={cellsGeoJson ? 'despoblacion-cells-fill' : (detectionGeoJson ? 'stones-detections-fill' : undefined)}
              paint={{ 'raster-opacity': 0.9, 'raster-fade-duration': 0 }}
            />
          </Source>
        )}
      </Map>
      <img
        src={imageUrl}
        alt=""
        className="orthophoto-loader"
        onLoad={() => setImageOk(true)}
        onError={() => setImageOk(false)}
      />
    </div>
  );
}
