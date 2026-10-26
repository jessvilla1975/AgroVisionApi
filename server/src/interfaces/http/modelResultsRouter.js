import { Router } from 'express';
import { sendDomainError } from './httpError.js';

export function createModelResultsRouter({
  repository,
  listModelResults,
  getModelRunDetail,
  getModelReview,
  startModelReview,
  cancelModelReview
}) {
  const router = Router();

  router.get('/', (req, res) => {
    try {
      return res.json(listModelResults.execute());
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  router.get('/:category/:task/:run', (req, res) => {
    try {
      const { category, task, run } = req.params;
      return res.json(getModelRunDetail.execute(category, task, run));
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  router.get('/:category/:task/:run/revision', (req, res) => {
    try {
      const { category, task, run } = req.params;
      return res.json(getModelReview.execute(category, task, run));
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  router.post('/:category/:task/:run/revision', (req, res) => {
    try {
      const { category, task, run } = req.params;
      return res.json(startModelReview.execute(category, task, run));
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  router.post('/revision/cancelar', (req, res) => {
    try {
      return res.json(cancelModelReview.execute());
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  router.get('/:category/:task/:run/archivos/*', (req, res) => {
    const { category, task, run } = req.params;
    const filePath = repository.resolveFile(category, task, run, req.params[0]);
    if (!filePath) return res.status(404).send('Not found');
    return res.sendFile(filePath);
  });

  return router;
}
