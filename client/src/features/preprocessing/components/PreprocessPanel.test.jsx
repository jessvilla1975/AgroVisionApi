import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PreprocessPanel, { PREPROCESS_PRESETS } from './PreprocessPanel';
import { listPreprocessed, startPreprocess } from '../api/preprocessApi';

vi.mock('../api/preprocessApi', () => ({
  cancelPreprocess: vi.fn(),
  listPreprocessed: vi.fn(async () => []),
  preprocessedDownloadUrl: vi.fn(),
  preprocessedImageUrl: vi.fn(),
  startPreprocess: vi.fn()
}));

describe('preprocesamiento', () => {
  beforeEach(() => {
    vi.mocked(listPreprocessed).mockClear();
    vi.mocked(startPreprocess).mockReset();
  });

  it('guarda la receta de cada clase', () => {
    expect(PREPROCESS_PRESETS.malezas).toMatchObject({
      exposure: 1, contrast: 11, saturation: 169, intensity: 107, hue: -18
    });
    expect(PREPROCESS_PRESETS.estres).toMatchObject({
      exposure: 0.95, contrast: 25, saturation: 170, intensity: 108, hue: -4
    });
    expect(PREPROCESS_PRESETS.piedras.contrast).toBe(50);
    expect(PREPROCESS_PRESETS.despoblacion.contrast).toBe(0);
  });

  it('cambia la exposición al elegir estrés y envía ese pipeline', async () => {
    startPreprocess.mockResolvedValue({ ok: true });
    render(<PreprocessPanel project="lote" />);
    await waitFor(() => expect(listPreprocessed).toHaveBeenCalled());
    const [pipeline] = screen.getAllByRole('combobox');
    fireEvent.change(pipeline, { target: { value: 'estres' } });
    expect(screen.getByText('95%')).toBeInTheDocument();
    expect(screen.getByText('-4°')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /preprocesar/i }));
    });
    expect(startPreprocess).toHaveBeenCalledWith('lote', expect.objectContaining({
      pipeline: 'estres',
      exposure: 0.95,
      hue: -4
    }));
  });
});
