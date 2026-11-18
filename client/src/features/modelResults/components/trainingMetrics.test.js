import { describe, expect, it } from 'vitest';
import {
  datasetName,
  delta,
  metricValue,
  rowLabel,
  thesisInk
} from './TrainingProgressView';

function node(attributes) {
  return { getAttribute: (name) => attributes[name] || '' };
}

describe('evolución de modelos', () => {
  const version = { id: '1', name: 'stones_v1.4.0', sourceProject: 'C:/datos/piedras', best: { mAP50: 0.928 }, testMetrics: { mAP50: null } };
  const first = { id: '2', name: 'run_20261116_0900', sourceProject: 'C:/datos/malezas', best: { mAP50: 0.5 }, testMetrics: { mAP50: 0.4 } };
  const second = { id: '3', name: 'run_20261116_1030', sourceProject: 'C:/datos/malezas', best: { mAP50: 0.7 }, testMetrics: { mAP50: 0.6 } };

  it('nombra la corrida por versión o por dataset cuando hay gemelas', () => {
    expect(datasetName(version)).toBe('piedras');
    expect(rowLabel(version, [version])).toBe('stones_v1.4.0');
    expect(rowLabel(first, [first])).toBe('malezas');
    expect(rowLabel(first, [first, second])).toBe('malezas 09:00');
    expect(rowLabel(second, [first, second])).toBe('malezas 10:30');
  });

  it('lee validación o prueba y calcula el cambio', () => {
    expect(metricValue(version, 'mAP50', 'val')).toBe(0.928);
    expect(metricValue(version, 'mAP50', 'test')).toBeNull();
    expect(metricValue(second, 'mAP50', 'test')).toBe(0.6);
    expect(delta(0.7, 0.5)).toBeCloseTo(0.2);
    expect(delta(null, 0.5)).toBeNull();
  });

  it('pinta cada muestra de la leyenda con un color distinto', () => {
    expect(thesisInk(node({ stroke: '#f59e0b' }))).toBe('#111111');
    expect(thesisInk(node({ stroke: '#c084fc' }))).toBe('#1f4e79');
    expect(thesisInk(node({ stroke: '#4ade80' }))).toBe('#2f6b4f');
    expect(thesisInk(node({ fill: '#38bdf8' }))).toBe('#8c3a3a');
    expect(thesisInk(node({ stroke: '#d0d0d0' }))).toBeNull();
  });
});
