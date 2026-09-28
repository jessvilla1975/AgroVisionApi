import { Router } from 'express';
import { listOdmQualities } from '../../domain/odm/OdmQuality.js';
import { sendDomainError } from './httpError.js';

export function createOdmControlRouter({ cancelOdmProcess, jobs }) {
  const router = Router();
  router.get('/quality-presets', (_req, res) => {
    res.json({ presets: listOdmQualities() });
  });
  router.post('/cancel', async (_req, res) => {
    try {
      return res.json(await cancelOdmProcess.execute());
    } catch (error) {
      return sendDomainError(res, error);
    }
  });
  router.get('/status', (_req, res) => res.json(jobs.snapshot()));
  return router;
}

export function createOdmStartRouter({ startOdmProcess }) {
  const router = Router();
  router.post('/:project/process', (req, res) => {
    try {
      const quality = req.body?.quality || req.query.quality;
      return res.json(startOdmProcess.execute(req.params.project, quality));
    } catch (error) {
      return sendDomainError(res, error);
    }
  });
  return router;
}
