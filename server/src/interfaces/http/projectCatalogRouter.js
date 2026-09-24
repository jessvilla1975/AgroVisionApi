import { Router } from 'express';

export function createProjectCatalogRouter(projectCatalog, onProjectSelected = () => {}) {
  const router = Router();

  router.post('/', (req, res) => {
    try {
      const project = projectCatalog.create(req.body?.name);
      onProjectSelected(project.name);
      return res.status(201).json({ project: project.name, path: project.path });
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
  });

  router.get('/', (_req, res) => {
    try {
      return res.json(projectCatalog.list());
    } catch {
      return res.status(500).json({ error: 'No se pudieron listar los proyectos' });
    }
  });

  return router;
}
