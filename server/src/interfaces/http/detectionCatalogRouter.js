import { Router } from 'express';

export function createDetectionCatalogRouter(modelCatalog) {
  const router = Router();

  router.get('/models', (_req, res) => {
    res.json({ models: modelCatalog.list() });
  });

  return router;
}
