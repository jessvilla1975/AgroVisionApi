import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Map, { Layer, NavigationControl, Source } from 'react-map-gl/mapbox';
import { readMapboxToken, getMapboxStyleUrlStreets } from '../map/mapboxConfig';
import MapboxMissingToken from './MapboxMissingToken';
import './OrthophotoPlane.css';

const WORLD_VIEW = { longitude: 10, latitude: 18, zoom: 1.35, pitch: 0, bearing: 0 };
const GLOBE_FOG = {
  color: 'rgb(186, 210, 235)',
  'high-color': 'rgb(36, 92, 223)',
  'horizon-blend': 0.04,
  'space-color': 'rgb(8, 12, 24)',
  'star-intensity': 0.55
};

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

function toLngLatBounds(bounds) {
  const [[minLat, minLon], [maxLat, maxLon]] = bounds;
  return [
    [minLon, minLat],
    [maxLon, maxLat],
  ];
}

export default function OrthophotoPlane({
  imageUrl,
  bounds,
  detectionBoxes = [],
  detectionPolygons = [],
  cellsGeoJson = null,
  revealFromWorld = false,
  onPlaced = null,
  placing = false
}) {
  const token = readMapboxToken();
  const mapStyle = getMapboxStyleUrlStreets();
  const mapRef = useRef(null);
  const containerRef = useRef(null);
  const animatingRef = useRef(false);
  const hadBoundsRef = useRef(Boolean(bounds));
  const [imageOk, setImageOk] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [rasterReady, setRasterReady] = useState(false);
  const placedForRef = useRef('');
  const fittedKeyRef = useRef('');
  const rasterReadyRef = useRef(false);
  rasterReadyRef.current = rasterReady;

  const coordinates = useMemo(
    () => (bounds ? boundsToImageCoordinates(bounds) : null),
    [bounds]
  );

  const initialViewState = useMemo(() => {
    if (revealFromWorld || !bounds) return WORLD_VIEW;
    return {
      bounds: toLngLatBounds(bounds),
      fitBoundsOptions: { padding: 24, maxZoom: 21 },
    };
  }, [bounds, revealFromWorld]);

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

  const fitOrtho = useCallback((animate) => {
    const map = mapRef.current?.getMap();
    if (!map || !bounds) return;
    if (!animate && animatingRef.current) return;
    if (animate) animatingRef.current = true;
    map.fitBounds(toLngLatBounds(bounds), {
      padding: 48,
      maxZoom: animate ? 17 : 21,
      duration: animate ? 3400 : 0,
      essential: true
    });
    if (animate) {
      map.once('moveend', () => {
        animatingRef.current = false;
      });
    }
  }, [bounds]);

  const showWorld = useCallback((animate) => {
    const map = mapRef.current?.getMap();
    if (!map) return;
    map.easeTo({
      ...WORLD_VIEW,
      duration: animate ? 1100 : 0,
      essential: true
    });
  }, []);

  useEffect(() => {
    setImageOk(false);
    setRasterReady(false);
    placedForRef.current = '';
  }, [imageUrl]);

  useEffect(() => {
    if (!placing) return;
    setRasterReady(false);
    placedForRef.current = '';
    fittedKeyRef.current = '';
  }, [placing]);

  useEffect(() => {
    if (!imageOk || !bounds || !mapReady || !imageUrl) return undefined;
    const map = mapRef.current?.getMap();
    if (!map) return undefined;
    const finish = () => {
      if (animatingRef.current) return;
      if (!map.getSource('ortho-raster') || !map.isSourceLoaded('ortho-raster')) return;
      if (placedForRef.current === imageUrl) return;
      placedForRef.current = imageUrl;
      setRasterReady(true);
      onPlaced?.();
    };
    map.on('sourcedata', finish);
    map.on('idle', finish);
    finish();
    return () => {
      map.off('sourcedata', finish);
      map.off('idle', finish);
    };
  }, [imageOk, bounds, mapReady, imageUrl, onPlaced]);

  useEffect(() => {
    if (!mapReady) return;
    const hadBounds = hadBoundsRef.current;
    hadBoundsRef.current = Boolean(bounds);
    if (!bounds) {
      fittedKeyRef.current = '';
      if (revealFromWorld && hadBounds) showWorld(true);
      return;
    }
    if (revealFromWorld && !rasterReady) return;
    const [[minLat, minLon], [maxLat, maxLon]] = bounds;
    const key = `${minLat},${minLon},${maxLat},${maxLon}`;
    if (key === fittedKeyRef.current) return;
    fittedKeyRef.current = key;
    fitOrtho(revealFromWorld);
  }, [mapReady, bounds, fitOrtho, revealFromWorld, showWorld, rasterReady]);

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
      if (bounds && !(revealFromWorld && !rasterReadyRef.current)) fitOrtho(false);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [fitOrtho, bounds, revealFromWorld]);

  const handleMapLoad = useCallback(() => {
    const map = mapRef.current?.getMap();
    if (!map) return;
    if (revealFromWorld && typeof map.setProjection === 'function') {
      map.setProjection('globe');
      if (typeof map.setFog === 'function') map.setFog(GLOBE_FOG);
    }
    requestAnimationFrame(() => {
      map.resize();
      setMapReady(true);
    });
  }, [revealFromWorld]);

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
        projection={revealFromWorld ? 'globe' : undefined}
        style={{ width: '100%', height: '100%' }}
        className="orthophoto-map"
        minZoom={revealFromWorld ? 0 : 3}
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
                'line-width': 1,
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
        {imageOk && imageUrl && coordinates && (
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
      {imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          className="orthophoto-loader"
          onLoad={() => setImageOk(true)}
          onError={() => {
            setImageOk(false);
            setRasterReady(true);
            onPlaced?.();
          }}
        />
      ) : null}
      {!rasterReady && (placing || (revealFromWorld && imageUrl)) && (
        <div className="map-placement" role="status">
          <div className="gps-locator" aria-hidden="true">
            <span className="gps-ring" />
            <span className="gps-ring gps-ring-delay" />
            <span className="gps-dot" />
          </div>
          <p>Ubicando el ortomosaico en el mapa…</p>
          <div className="map-placement-bar" aria-hidden="true">
            <div className="map-placement-fill is-indeterminate" />
          </div>
        </div>
      )}
    </div>
  );
}
