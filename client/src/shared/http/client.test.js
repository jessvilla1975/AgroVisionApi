import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchBinary, getJson, headOk, readJson, saveBlob, sendJson } from './client';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('cliente HTTP', () => {
  it('lee el mensaje de error del API', async () => {
    await expect(readJson({
      ok: false,
      status: 409,
      json: async () => ({ error: 'Proyecto en proceso de eliminación' })
    })).rejects.toThrow('Proyecto en proceso de eliminación');

    await expect(readJson({
      ok: false,
      status: 500,
      json: async () => { throw new Error('no es json'); }
    })).rejects.toThrow('Error 500');
  });

  it('envía JSON y consulta con GET', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true }) }));
    vi.stubGlobal('fetch', fetchMock);

    await sendJson('/projects', 'POST', { name: 'Lote Norte' });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/projects'),
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Lote Norte' })
      })
    );

    await getJson('/projects');
    expect(fetchMock).toHaveBeenLastCalledWith(expect.stringContaining('/projects'), {});
  });

  it('headOk responde falso si el servidor no contesta', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true })));
    await expect(headOk('/projects/lote/outline')).resolves.toBe(true);

    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('red'); }));
    await expect(headOk('/projects/lote/outline')).resolves.toBe(false);
  });

  it('recupera el nombre del GeoTIFF y descarga el archivo', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      blob: async () => new Blob(['tiff']),
      headers: { get: () => 'attachment; filename="lote_detecciones.tif"' }
    })));
    const file = await fetchBinary('/projects/lote/detection/model/download-tif');
    expect(file.filename).toBe('lote_detecciones.tif');

    const clicked = [];
    const link = { click: () => clicked.push('click'), remove: () => {} };
    vi.spyOn(document, 'createElement').mockReturnValue(link);
    vi.spyOn(document.body, 'appendChild').mockImplementation(() => link);
    URL.createObjectURL = () => 'blob:lote';
    URL.revokeObjectURL = () => {};
    saveBlob(file.blob, file.filename);
    expect(link.download).toBe('lote_detecciones.tif');
    expect(clicked).toEqual(['click']);
  });
});
