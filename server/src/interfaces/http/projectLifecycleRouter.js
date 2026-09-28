import { Router } from 'express';
import { sendDomainError } from './httpError.js';

export function createProjectLifecycleRouter({ deleteProject, jobs }) {
  const router = Router();

  router.param('project', (req, res, next, project) => {
    if (jobs.deletingProjects.has(project) && req.method !== 'DELETE') {
      return res.status(409).json({ error: 'Proyecto en proceso de eliminación' });
    }
    next();
  });

  router.delete('/:project', async (req, res) => {
    try {
      const result = await deleteProject.execute(req.params.project);
      return res.json(result);
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  return router;
}
