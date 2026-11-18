import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMapboxStyleUrlSatellite, getMapboxStyleUrlStreets, readMapboxToken } from './mapboxConfig';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Mapbox', () => {
  it('quita comillas del token y no arma un estilo si falta', () => {
    vi.stubEnv('VITE_MAPBOX_TOKEN', '');
    expect(readMapboxToken()).toBe('');
    expect(getMapboxStyleUrlSatellite()).toBeNull();
    expect(getMapboxStyleUrlStreets()).toBeNull();
  });

  it('usa satélite en proyectos y calles en el mapa base', () => {
    vi.stubEnv('VITE_MAPBOX_TOKEN', '"pk.prueba"');
    vi.stubEnv('VITE_MAPBOX_SATELLITE_STYLE', '');
    vi.stubEnv('VITE_MAPBOX_STYLE', 'mapbox/outdoors-v12');
    expect(readMapboxToken()).toBe('pk.prueba');
    expect(getMapboxStyleUrlSatellite()).toBe('mapbox://styles/mapbox/satellite-v9');
    expect(getMapboxStyleUrlStreets()).toBe('mapbox://styles/mapbox/outdoors-v12');
  });
});
