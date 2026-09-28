import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Map, { Marker, NavigationControl, Popup } from 'react-map-gl/mapbox';
import mapboxgl from 'mapbox-gl';
import { readMapboxToken, getMapboxStyleUrlSatellite } from '../../shared/map/mapboxConfig';
import MapboxMissingToken from '../../shared/ui/MapboxMissingToken';
import './MapView.css';

export default function MapView({ photos }) {
  const token = readMapboxToken();
  const mapStyle = getMapboxStyleUrlSatellite();
  const mapRef = useRef(null);
  const [popupPhoto, setPopupPhoto] = useState(null);

  const geoPhotos = useMemo(
    () => photos.filter(p => p.lat != null && p.lng != null),
    [photos]
  );

  const initialViewState = useMemo(() => {
    if (geoPhotos.length === 0) {
      return { longitude: -74.1, latitude: 4.6, zoom: 6 };
    }
    let minLng = Infinity;
    let minLat = Infinity;
    let maxLng = -Infinity;
    let maxLat = -Infinity;
    for (const p of geoPhotos) {
      minLng = Math.min(minLng, p.lng);
      minLat = Math.min(minLat, p.lat);
      maxLng = Math.max(maxLng, p.lng);
      maxLat = Math.max(maxLat, p.lat);
    }
    return {
      bounds: [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      fitBoundsOptions: { padding: 40, maxZoom: 18 },
    };
  }, [geoPhotos]);

  const fitPhotos = useCallback(() => {
    const map = mapRef.current?.getMap();
    if (!map || geoPhotos.length === 0) return;
    const b = new mapboxgl.LngLatBounds();
    for (const p of geoPhotos) {
      b.extend([p.lng, p.lat]);
    }
    map.fitBounds(b, { padding: 40, maxZoom: 18 });
  }, [geoPhotos]);

  useEffect(() => {
    fitPhotos();
  }, [fitPhotos]);

  if (!token || !mapStyle) {
    return <MapboxMissingToken title="Posición de fotos (Mapbox)" />;
  }

  return (
    <div className="map-container mapbox-map-wrap">
      <Map
        ref={mapRef}
        mapboxAccessToken={token}
        mapStyle={mapStyle}
        initialViewState={initialViewState}
        style={{ width: '100%', height: '100%' }}
        reuseMaps
        onLoad={fitPhotos}
        onClick={() => setPopupPhoto(null)}
      >
        <NavigationControl position="top-right" showCompass={false} />
        {geoPhotos.map((photo) => (
          <Marker
            key={photo.name}
            longitude={photo.lng}
            latitude={photo.lat}
            anchor="center"
            onClick={(e) => {
              e.originalEvent.stopPropagation();
              setPopupPhoto(photo);
            }}
          >
            <div className="photo-marker-dot" title={photo.name} />
          </Marker>
        ))}
        {popupPhoto && (
          <Popup
            longitude={popupPhoto.lng}
            latitude={popupPhoto.lat}
            anchor="bottom"
            onClose={() => setPopupPhoto(null)}
            closeOnClick={false}
            offset={12}
          >
            <div className="photo-popup">
              <strong>{popupPhoto.name}</strong>
              <br />
              Lat: {popupPhoto.lat.toFixed(6)}
              <br />
              Lng: {popupPhoto.lng.toFixed(6)}
              {popupPhoto.alt != null && (
                <>
                  <br />
                  Alt: {popupPhoto.alt.toFixed(1)}m
                </>
              )}
            </div>
          </Popup>
        )}
      </Map>
    </div>
  );
}
