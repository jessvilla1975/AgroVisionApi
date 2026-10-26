import { Router } from 'express';
import { sendDomainError } from './httpError.js';

export function createCustomTrainingRouter({
  browseTrainingFolder,
  inspectTrainingDataset,
  getCustomTrainingStatus,
  getCustomTrainingOptions,
  startCustomTraining,
  cancelCustomTraining,
  dismissCustomTraining
}) {
  const router = Router();
  const handle = (action) => async (req, res) => {
    try {
      return res.json(await action(req));
    } catch (error) {
      return sendDomainError(res, error);
    }
  };

  router.get('/opciones', handle(() => getCustomTrainingOptions.execute()));
  router.get('/estado', handle(() => getCustomTrainingStatus.execute()));
  router.get('/explorar', handle((req) => browseTrainingFolder.execute(req.query.path || '')));
  router.post('/inspeccionar', handle((req) => inspectTrainingDataset.execute(req.body?.folder)));
  router.post('/entrenar', handle((req) => startCustomTraining.execute(req.body || {})));
  router.post('/entrenar/cancelar', handle(() => cancelCustomTraining.execute()));
  router.post('/estado/limpiar', handle(() => dismissCustomTraining.execute()));
  return router;
}
