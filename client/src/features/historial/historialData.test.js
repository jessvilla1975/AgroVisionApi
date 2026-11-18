import { describe, expect, it } from 'vitest';
import { buildRecommendations, metricValue } from './historialData';

const lote = (extra) => ({
  name: 'Lote Norte',
  hasImages: true,
  hasOrtho: true,
  hasPolygons: true,
  piedras: null,
  despoblacion: null,
  ...extra
});

describe('recomendaciones del historial', () => {
  it('pide el ortomosaico antes de detectar', () => {
    const recs = buildRecommendations([lote({ hasOrtho: false })]);
    expect(recs.map((item) => item.title)).toEqual(['Generar ortomosaico']);
  });

  it('clasifica piedras y despoblación por umbral', () => {
    const recs = buildRecommendations([
      lote({
        piedras: { total: 50, avgConf: 0.3 },
        despoblacion: { pct: 15, despoblada_m2: 20000, analizada_m2: 100000 }
      }),
      lote({
        name: 'Lote Sur',
        piedras: { total: 2, avgConf: 0.9 },
        despoblacion: { pct: 1, despoblada_m2: 100, analizada_m2: 10000 }
      })
    ]);
    const titles = recs.map((item) => `${item.project}: ${item.title}`);
    expect(titles).toContain('Lote Norte: Programar retiro de piedras');
    expect(titles).toContain('Lote Norte: Verificar detecciones de baja confianza');
    expect(titles).toContain('Lote Norte: Planificar resiembra');
    expect(titles).toContain('Lote Sur: Nivel de piedras bajo');
    expect(titles).toContain('Lote Sur: Cobertura saludable');
    expect(titles).toContain('Todos: Priorizar intervención global');
    expect(recs[0].priority).toBe('alta');
  });

  it('lee el total de piedras y el porcentaje de despoblación', () => {
    const project = lote({
      piedras: { total: 12, avgConf: 0.8 },
      despoblacion: { pct: 6.5, despoblada_m2: 10, analizada_m2: 100 }
    });
    expect(metricValue(project, 'piedras')).toBe(12);
    expect(metricValue(project, 'despoblacion')).toBe(6.5);
    expect(metricValue(lote(), 'piedras')).toBeNull();
  });
});
