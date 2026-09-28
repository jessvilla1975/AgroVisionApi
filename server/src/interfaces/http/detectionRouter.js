import { Router } from 'express';
import { sendDomainError } from './httpError.js';

function sendFileOr404(res, filePath) {
  if (!filePath) return res.status(404).send('Not found');
  res.set('Cache-Control', 'no-store');
  return res.sendFile(filePath);
}

function sendGeoTiff(res, { filePath, downloadName }) {
  res.set('Content-Type', 'image/tiff');
  res.set('Content-Disposition', `attachment; filename="${downloadName}"`);
  res.set('Cache-Control', 'no-store');
  return res.sendFile(filePath);
}

export function createDetectionRouter({
  store,
  composer,
  startModelDetection,
  startStonesDetection,
  startDespoblacionDetection,
  getModelDetectionResult,
  getStonesDetectionResult,
  getDespoblacionResult,
  exportModelOverlay,
  exportStonesOverlay,
  clearModelDetections
}) {
  const router = Router();

  router.post('/:project/detection/model/clear', (req, res) => {
    try {
      return res.json(clearModelDetections.execute(req.params.project));
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  router.post('/:project/detection/model', async (req, res) => {
    try {
      return res.json(await startModelDetection.execute(req.params.project, req.body || {}));
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  router.get('/:project/detection/model', (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      return res.json(getModelDetectionResult.execute(req.params.project));
    } catch {
      return res.status(500).json({ error: 'No se pudo leer el resultado de detección' });
    }
  });

  router.delete('/:project/detection/model', (req, res) => {
    try {
      return res.json(clearModelDetections.execute(req.params.project));
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  router.get('/:project/detection/model/download-tif', async (req, res) => {
    try {
      return sendGeoTiff(res, await exportModelOverlay.execute(req.params.project));
    } catch (error) {
      if (error.status === 404) return sendDomainError(res, error);
      return res.status(500).json({ error: `No se pudo generar el GeoTIFF: ${error.message}` });
    }
  });

  router.get('/:project/detection/model/tiles/combined/:filename', async (req, res) => {
    try {
      const output = await composer.compose(req.params.project, req.params.filename);
      if (!output) return res.status(404).send('Not found');
      res.type('png');
      res.set('Cache-Control', 'no-store');
      return res.send(output);
    } catch (error) {
      return res.status(500).json({ error: `No se pudo componer la tesela: ${error.message}` });
    }
  });

  router.get('/:project/detection/model/tiles/:runKey/:filename', (req, res) => {
    return sendFileOr404(
      res,
      store.resolveModelRunTile(req.params.project, req.params.runKey, req.params.filename)
    );
  });

  router.get('/:project/detection/model/tiles/:filename', (req, res) => {
    return sendFileOr404(
      res,
      store.resolveModelLegacyTile(req.params.project, req.params.filename)
    );
  });

  router.post('/:project/detection/stones', async (req, res) => {
    try {
      return res.json(await startStonesDetection.execute(req.params.project, req.body || {}));
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  router.get('/:project/detection/stones', (req, res) => {
    try {
      return res.json(getStonesDetectionResult.execute(req.params.project));
    } catch {
      return res.status(500).json({ error: 'No se pudo leer resultados de detección' });
    }
  });

  router.get('/:project/detection/stones/overlay', (req, res) => {
    return sendFileOr404(res, store.resolveStonesOverlay(req.params.project));
  });

  router.get('/:project/detection/stones/download-tif', async (req, res) => {
    try {
      return sendGeoTiff(res, await exportStonesOverlay.execute(req.params.project));
    } catch (error) {
      if (error.status === 404) return sendDomainError(res, error);
      return res.status(500).json({ error: `No se pudo generar el GeoTIFF: ${error.message}` });
    }
  });

  router.get('/:project/detection/stones/tiles/:filename', (req, res) => {
    return sendFileOr404(res, store.resolveStonesTile(req.params.project, req.params.filename));
  });

  router.post('/:project/detection/despoblacion', async (req, res) => {
    try {
      return res.json(await startDespoblacionDetection.execute(req.params.project, req.body || {}));
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  router.get('/:project/detection/despoblacion', (req, res) => {
    try {
      return res.json(getDespoblacionResult.execute(req.params.project));
    } catch {
      return res.status(500).json({ error: 'No se pudo leer resultados de despoblación' });
    }
  });

  router.get('/:project/detection/despoblacion/overlay', (req, res) => {
    return sendFileOr404(res, store.resolveDespoblacionOverlay(req.params.project));
  });

  router.get('/:project/detection/despoblacion/outline', (req, res) => {
    return sendFileOr404(res, store.resolveDespoblacionOutline(req.params.project));
  });

  return router;
}
