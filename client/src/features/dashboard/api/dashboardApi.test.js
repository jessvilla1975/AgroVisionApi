import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDetectionResult } from '../../detection/api/detectionApi';
import { listModelResults } from '../../modelResults/api/modelResultsApi';
import { listProjects } from '../../projects/api/projectApi';
import { loadDashboardSnapshot, summarizeDetections, summarizeModels } from './dashboardApi';

vi.mock('../../detection/api/detectionApi', () => ({ getDetectionResult: vi.fn() }));
vi.mock('../../modelResults/api/modelResultsApi', () => ({ listModelResults: vi.fn() }));
vi.mock('../../projects/api/projectApi', () => ({ listProjects: vi.fn() }));

describe('summarizeDetections', () => {
  it('agrupa por clase, reparte la confianza y no repite teselas', () => {
    const summary = summarizeDetections({
      total_detections: 4,
      detections: [
        { model_label: 'Malezas', confidence: 0.4, tile: 'a.jpg', color: '#000000' },
        { class_name: 'Malezas', confidence: 0.62, tile: 'a.jpg' },
        { model_label: 'Estrés', confidence: 0.8, tile: 'b.jpg' },
        { model_label: 'Piedras', confidence: 0.91, tile: 'b.jpg' },
        { model_label: 'Piedras', confidence: 0.96, tile: 'c.jpg' },
        { model_label: 'Piedras', confidence: 'no-numero', tile: 'c.jpg' }
      ]
    });

    expect(summary.total).toBe(4);
    expect(summary.tiles).toBe(3);
    expect(summary.classes.map((item) => [item.name, item.count])).toEqual([
      ['Piedras', 3],
      ['Malezas', 2],
      ['Estrés', 1]
    ]);
    expect(summary.classes[0].confidence).toEqual([0, 0, 0, 2]);
    expect(summary.classes[1].color).toBe('#2563eb');
    expect(summary.classes[1].confidence).toEqual([1, 1, 0, 0]);
    expect(summary.classes[2].color).toBe('#f59e0b');
    expect(summary.avgConf).toBeCloseTo((0.4 + 0.62 + 0.8 + 0.91 + 0.96) / 5);
  });

  it('devuelve ceros cuando el lote no tiene detecciones', () => {
    expect(summarizeDetections(null)).toEqual({
      total: 0,
      avgConf: 0,
      tiles: 0,
      classes: []
    });
  });
});

describe('summarizeModels', () => {
  it('elige el mejor mAP50 de detección y conserva la segmentación si no hay otra', () => {
    const models = summarizeModels({
      categories: [
        { id: 'weeds', label: 'Malezas', color: '#2563eb' },
        { id: 'stress', label: 'Estrés', color: '#f59e0b' },
        { id: 'stones', label: 'Piedras', color: '#e6194b' }
      ],
      runs: [
        { category: 'weeds', taskKey: 'segmentation', name: 'weeds_v1.0.0', epochs: 80, bestEpoch: 40, best: { mAP50: 0.99 } },
        { category: 'weeds', taskKey: 'detection', name: 'weeds_v1.0.8', epochs: 120, bestEpoch: 90, best: { mAP50: 0.913, precision: 0.8579, recall: 0.8421, mAP50_95: 0.5629 } },
        { category: 'stress', taskKey: 'segmentation', name: 'stress_seg', epochs: 10, bestEpoch: 8, best: { mAP50: 0.4 } }
      ]
    });

    expect(models[0].best.name).toBe('weeds_v1.0.8');
    expect(models[0].best.mAP50).toBe(0.913);
    expect(models[1].best.name).toBe('stress_seg');
    expect(models[2].best).toBeNull();
    expect(models[2].runs).toBe(0);
  });
});

describe('loadDashboardSnapshot', () => {
  beforeEach(() => {
    vi.mocked(listProjects).mockReset();
    vi.mocked(listModelResults).mockReset();
    vi.mocked(getDetectionResult).mockReset();
  });

  it('une proyectos y modelos, y deja vacío un lote cuya detección falla', async () => {
    listProjects.mockResolvedValue([
      { name: 'lote', hasOrtho: true, hasPolygons: true },
      { name: 'nuevo', hasOrtho: false, hasPolygons: false }
    ]);
    listModelResults.mockResolvedValue({ categories: [], runs: [] });
    getDetectionResult.mockImplementation(async (name) => {
      if (name === 'nuevo') throw new Error('sin detecciones');
      return { detections: [{ model_label: 'Piedras', confidence: 0.9, tile: 'a.jpg' }] };
    });

    const snapshot = await loadDashboardSnapshot();
    expect(snapshot.projects[0].total).toBe(1);
    expect(snapshot.projects[0].hasOrtho).toBe(true);
    expect(snapshot.projects[1].total).toBe(0);
    expect(snapshot.models).toEqual([]);
  });

  it('sigue mostrando los lotes si el catálogo de modelos no responde', async () => {
    listProjects.mockResolvedValue([]);
    listModelResults.mockRejectedValue(new Error('caido'));
    const snapshot = await loadDashboardSnapshot();
    expect(snapshot).toEqual({ projects: [], models: [] });
  });
});
