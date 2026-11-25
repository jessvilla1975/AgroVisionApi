import fs from 'fs';
import { Router } from 'express';
import { sendDomainError } from './httpError.js';

export function createPreprocessRouter({ layout, startPreprocess, cancelPreprocess, preprocessRunner }) {
  const router = Router();

  router.post('/:project/preprocess', (req, res) => {
    try {
      return res.json(startPreprocess.execute(req.params.project, req.body || {}));
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  router.post('/:project/preprocess/cancel', (req, res) => {
    try {
      return res.json(cancelPreprocess.execute(req.params.project));
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  router.get('/:project/preprocess/settings', (req, res) => {
    const filePath = layout.join(req.params.project, 'preprocesadas', '_config.json');
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Sin preprocesamiento' });
    res.set('Cache-Control', 'no-store');
    res.type('json').send(fs.readFileSync(filePath, 'utf8'));
  });

  router.get('/:project/preprocessed', (req, res) => {
    res.json(preprocessRunner.listTiles(req.params.project));
  });

  router.get('/:project/preprocessed/:filename', (req, res) => {
    const filePath = layout.join(req.params.project, 'preprocesadas', req.params.filename);
    if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
    res.set('Cache-Control', 'no-store');
    res.sendFile(filePath);
  });

  router.get('/:project/preprocessed/:filename/download', (req, res) => {
    const filePath = layout.join(req.params.project, 'preprocesadas', req.params.filename);
    if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
    res.download(filePath);
  });

  return router;
}
