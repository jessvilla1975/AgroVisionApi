import { describe, expect, it } from 'vitest';
import {
  buildClassLegend,
  detectionsToMapOverlays,
  pixelToCoordinate
} from './detectionGeo';

const bounds = [[4, -76], [5, -75]];

describe('detectionGeo', () => {
  it('convierte píxeles a coordenadas geográficas', () => {
    expect(pixelToCoordinate([50, 25], bounds, 100, 100)).toEqual([-75.5, 4.75]);
  });

  it('convierte máscaras y cajas sin mezclar representaciones', () => {
    const overlays = detectionsToMapOverlays([
      {
        class_name: 'maleza',
        color: '#3cb44b',
        polygon_global: [[0, 0], [100, 0], [100, 100]]
      },
      {
        class_name: 'piedra',
        model_label: 'Piedras',
        color: '#e6194b',
        bbox_global: { x1: 10, y1: 20, x2: 30, y2: 40 }
      }
    ], bounds, 100, 100);

    expect(overlays.polygons).toHaveLength(1);
    expect(overlays.polygons[0].points[0]).toEqual([-76, 5]);
    expect(overlays.boxes).toEqual([{
      bounds: [-75.9, 4.6, -75.7, 4.8],
      color: '#e6194b',
      className: 'Piedras'
    }]);
  });

  it('crea una leyenda única por clase', () => {
    expect(buildClassLegend([
      { class_name: 'maleza', color: '#3cb44b' },
      { class_name: 'maleza', color: '#3cb44b' },
      { class_name: 'suelo', model_label: 'Piedras', color: '#e6194b' }
    ])).toEqual([
      { name: 'maleza', color: '#3cb44b' },
      { name: 'Piedras', color: '#e6194b' }
    ]);
  });
});
