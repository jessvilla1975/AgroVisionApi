import { describe, expect, it, vi } from 'vitest';
import { API_BASE_URL } from '../../../shared/config/api';
import {
  detectionCombinedTileUrl,
  detectionTileUrl,
  orthophotoDownloadUrl
} from './detectionApi';
import { modelRunFileUrl } from '../../modelResults/api/modelResultsApi';
import { polygonImageUrl, preprocessedImageUrl } from '../../preprocessing/api/preprocessApi';
import { getOrthophotoOverlay, orthophotoPreviewUrl } from '../../projects/api/projectApi';

describe('rutas de archivos del lote', () => {
  it('codifica el proyecto, la corrida y el nombre de la tesela', () => {
    expect(detectionTileUrl('Lote Norte', '__legacy__', 'a b.jpg'))
      .toBe(`${API_BASE_URL}/projects/Lote%20Norte/detection/model/tiles/a%20b.jpg`);
    expect(detectionTileUrl('lote', 'weeds_v1.0.8', '0001.jpg'))
      .toBe(`${API_BASE_URL}/projects/lote/detection/model/tiles/weeds_v1.0.8/0001.jpg`);
    expect(detectionCombinedTileUrl('lote', '0001.jpg'))
      .toContain('/detection/model/tiles/combined/0001.jpg');
    expect(orthophotoDownloadUrl('lote')).toContain('/detection/model/download-tif');
    expect(preprocessedImageUrl('lote', '0001.jpg', 3)).toContain('/preprocessed/0001.jpg?t=3');
    expect(polygonImageUrl('lote', '0001.png')).toContain('/poligonos/0001.png');
    expect(modelRunFileUrl(
      { category: 'stress', taskKey: 'detection', name: 'stress_v1.1.5' },
      'weights/best.pt'
    )).toContain('/model-results/stress/detection/stress_v1.1.5/archivos/weights/best.pt');
    expect(orthophotoPreviewUrl('lote', 2)).toContain('/orthophoto/preview?t=2');
  });

  it('trata un ortomosaico ausente como lote sin límites', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ status: 404 })));
    await expect(getOrthophotoOverlay('lote')).resolves.toEqual({ bounds: null });
    vi.unstubAllGlobals();
  });
});
