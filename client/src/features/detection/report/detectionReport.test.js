import { describe, expect, it } from 'vitest';
import { pipelineRows, summarizeDetectionReport } from './detectionReport';

describe('informe de detección', () => {
  it('arma la tabla del pipeline sin pedir la confianza', () => {
    const rows = pipelineRows({
      pipeline: 'estres',
      exposure: 0.95,
      contrast: 25,
      saturation: 170,
      intensity: 108,
      hue: -4,
      outputFormat: 'jpeg',
      steps: { exg_view: 'a', quitar_surcos: true }
    });
    expect(rows).toEqual([
      ['Pipeline', 'Estrés'],
      ['Exposición', '95%'],
      ['Contraste', '25'],
      ['Saturación', '170%'],
      ['Intensidad', '108%'],
      ['Tono', '-4°'],
      ['Formato', 'JPEG'],
      ['Vista ExG', 'ExG a'],
      ['Quitar surcos', 'Sí']
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/confianza/i);
  });

  it('cuenta detecciones por clase y elige la tesela con más marcas', () => {
    const summary = summarizeDetectionReport({
      total_tiles: 4,
      total_detections: 3,
      detections: [
        { class_name: 'Maleza', tile: 'a.jpg', confidence: 0.9, run_key: 'r1' },
        { class_name: 'Maleza', tile: 'a.jpg', confidence: 0.2, run_key: 'r1' },
        { class_name: 'Piedra', tile: 'b.jpg', confidence: 0.8, run_key: 'r1' }
      ],
      runs: [{
        selected_model_label: 'Malezas',
        selected_task: 'detection',
        selected_version: 'weeds_v1.0.8'
      }]
    });
    expect(summary.total).toBe(3);
    expect(summary.classes.map((item) => item.name)).toEqual(['Maleza', 'Piedra']);
    expect(summary.topTile).toMatchObject({ tile: 'a.jpg', count: 2 });
    expect(summary.runs[0]).toMatchObject({
      model: 'Malezas',
      task: 'Detección de objetos',
      version: 'weeds_v1.0.8',
      detections: 3,
      topTile: { tile: 'a.jpg', count: 2 }
    });
    expect(JSON.stringify(summary)).not.toMatch(/0\.9|confianza/);
  });

  it('separa la información de cada modelo corrido en el proyecto', () => {
    const summary = summarizeDetectionReport({
      total_detections: 3,
      detections: [
        { class_name: 'Maleza', tile: 'a.jpg', confidence: 0.91, run_key: 'weeds' },
        { class_name: 'Maleza', tile: 'a.jpg', confidence: 0.42, run_key: 'weeds' },
        { class_name: 'Piedra', tile: 'b.jpg', confidence: 0.77, run_key: 'stones' }
      ],
      runs: [
        {
          run_key: 'weeds',
          selected_model_label: 'Malezas',
          selected_task: 'detection',
          selected_version: 'weeds_v1.0.8',
          total_tiles: 10
        },
        {
          run_key: 'stones',
          selected_model_label: 'Piedras',
          selected_task: 'detection',
          selected_version: 'stones_v1.0.2',
          total_tiles: 10
        }
      ]
    });
    expect(summary.runs.map((run) => run.model)).toEqual(['Malezas', 'Piedras']);
    expect(summary.runs[0]).toMatchObject({
      detections: 2,
      tilesAnalyzed: 10,
      topTile: { tile: 'a.jpg', count: 2 },
      classes: [{ name: 'Maleza', count: 2 }]
    });
    expect(summary.runs[1]).toMatchObject({
      detections: 1,
      tilesAnalyzed: 10,
      topTile: { tile: 'b.jpg', count: 1 },
      classes: [{ name: 'Piedra', count: 1 }]
    });
    expect(JSON.stringify(summary)).not.toMatch(/0\.91|confianza/);
  });

  it('marca en el ortomosaico las teselas con más detecciones y el color del modelo', () => {
    const summary = summarizeDetectionReport({
      detections: [
        {
          class_name: 'Maleza',
          tile: 'tile_r002_c003.jpg',
          row: 2,
          col: 3,
          color: '#3cb44b',
          confidence: 0.81,
          run_key: 'weeds'
        },
        {
          class_name: 'Maleza',
          tile: 'tile_r002_c003.jpg',
          color: '#3cb44b',
          confidence: 0.33,
          run_key: 'weeds'
        },
        {
          class_name: 'Piedra',
          tile: 'tile_r004_c001.jpg',
          color: '#e6194b',
          confidence: 0.72,
          run_key: 'stones'
        }
      ],
      runs: [
        {
          run_key: 'weeds',
          selected_model_label: 'Malezas',
          selected_model_color: '#3cb44b',
          selected_task: 'detection',
          selected_version: 'v1',
          total_tiles: 4
        },
        {
          run_key: 'stones',
          selected_model_label: 'Piedras',
          selected_model_color: '#e6194b',
          selected_task: 'detection',
          selected_version: 'v2',
          total_tiles: 4
        }
      ]
    });
    expect(summary.highlights).toEqual([
      { row: 2, col: 3, tile: 'tile_r002_c003.jpg', count: 2, model: 'Malezas', color: '#3cb44b' },
      { row: 4, col: 1, tile: 'tile_r004_c001.jpg', count: 1, model: 'Piedras', color: '#e6194b' }
    ]);
    expect(JSON.stringify(summary.highlights)).not.toMatch(/confianza|0\.81/);
  });
});
