import fs from 'fs';
import { Router } from 'express';
import { sendDomainError } from './httpError.js';

export function createTilingRouter({ layout, splitProjectTiles, ensureProjectPolygons, splitter }) {
  const router = Router();

  router.post('/:project/ensure-polygons', async (req, res) => {
    try {
      return res.json(await ensureProjectPolygons.execute(req.params.project));
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  });

  router.get('/:project/poligonos', (req, res) => {
    res.json(splitter.listTiles(req.params.project));
  });

  router.get('/:project/poligonos/:filename', (req, res) => {
    const filePath = layout.join(req.params.project, 'poligonos', req.params.filename);
    if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
    res.sendFile(filePath);
  });

  router.get('/:project/poligonos/:filename/download', (req, res) => {
    const filePath = layout.join(req.params.project, 'poligonos', req.params.filename);
    if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
    res.download(filePath);
  });

  router.post('/:project/split', async (req, res) => {
    try {
      return res.json(await splitProjectTiles.execute(req.params.project, req.body || {}));
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  return router;
}
