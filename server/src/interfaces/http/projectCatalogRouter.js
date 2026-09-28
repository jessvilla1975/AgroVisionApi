import { Router } from 'express';

export function createProjectCatalogRouter(
  projectCatalog,
  onProjectSelected = () => {},
  onProjectRenamed = () => {},
  beforeProjectRenamed = async () => {}
) {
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

  router.patch('/:project', async (req, res) => {
    try {
      const previous = req.params.project;
      await beforeProjectRenamed(previous);
      const project = projectCatalog.rename(previous, req.body?.name);
      onProjectRenamed(previous, project.name);
      return res.json({ project: project.name, previous });
    } catch (error) {
      const status = error.message === 'Proyecto no encontrado' ? 404 : 400;
      return res.status(status).json({ error: error.message });
    }
  });

  return router;
}
