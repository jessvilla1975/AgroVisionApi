import fs from 'fs';
import { Router } from 'express';
import { sendDomainError } from './httpError.js';

export function createProjectAssetsRouter({
  layout,
  jobs,
  assets,
  previewService,
  photoUpload,
  orthophotoUpload,
  replaceOrthophoto,
  config
}) {
  const router = Router();

  router.post('/:project/upload', photoUpload.array('photos', config.upload.maxPhotoFiles), (req, res) => {
    jobs.currentProject = req.params.project;
    const photos = (req.files || []).map((file) => assets.readPhotoExif(file.path, file.originalname));
    res.json({ uploaded: req.files?.length || 0, photos });
  });

  router.post('/:project/orthophoto', orthophotoUpload.single('orthophoto'), async (req, res) => {
    const projectName = req.params.project;
    jobs.currentProject = projectName;
    try {
      return res.json(await replaceOrthophoto.execute(projectName, req.file));
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  router.get('/:project/photos', (req, res) => {
    res.json(assets.listPhotos(req.params.project));
  });

  router.get('/:project/images/:filename', (req, res) => {
    const filePath = layout.join(req.params.project, 'images', req.params.filename);
    if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
    res.set('Cache-Control', 'no-store');
    res.sendFile(filePath);
  });

  router.get('/:project/stats', (req, res) => res.json(assets.listStats(req.params.project)));

  router.get('/:project/stats/:filename', (req, res) => {
    const filePath = layout.join(req.params.project, 'opensfm', 'stats', req.params.filename);
    if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
    res.sendFile(filePath);
  });

  router.get('/:project/files', (req, res) => res.json(assets.listFiles(req.params.project)));

  router.get('/:project/orthophoto', (req, res) => {
    const orthoPath = layout.resolveOrthophotoPath(req.params.project);
    if (!fs.existsSync(orthoPath)) return res.status(404).json({ error: 'Ortomosaico no encontrado' });
    res.download(orthoPath, `${req.params.project}_ortomosaico.tif`);
  });

  router.get('/:project/orthophoto/preview', async (req, res) => {
    try {
      const previewPath = await previewService.ensurePreview(req.params.project);
      res.set('Cache-Control', 'no-store');
      return res.sendFile(previewPath);
    } catch (err) {
      return res.status(500).json({ error: `No se pudo generar preview: ${err.message}` });
    }
  });

  router.get('/:project/orthophoto/overlay', async (req, res) => {
    try {
      return res.json(await assets.overlayBounds(req.params.project));
    } catch (error) {
      return sendDomainError(res, error);
    }
  });

  router.get('/:project/pointcloud/info', (req, res) => {
    const pointCloudPath = layout.resolvePointCloudPath(req.params.project);
    if (!pointCloudPath) return res.status(404).json({ error: 'Nube de puntos no encontrada' });
    return res.json(layout.describePointCloudSource(pointCloudPath));
  });

  router.get('/:project/pointcloud/preview', async (req, res) => {
    try {
      const previewPath = await assets.ensurePointCloudPreview(req.params.project);
      res.set('Cache-Control', 'no-store');
      return res.sendFile(previewPath);
    } catch (error) {
      return res.status(error.status || 500).json({
        error: error.status === 404 ? error.message : `No se pudo generar preview de nube de puntos: ${error.message}`
      });
    }
  });

  router.get('/:project/pointcloud/sample', async (req, res) => {
    try {
      const binPath = await assets.ensurePointCloudSample(req.params.project);
      res.set('Content-Type', 'application/octet-stream');
      res.set('Cache-Control', 'no-store');
      return res.sendFile(binPath);
    } catch (error) {
      return res.status(error.status || 500).json({ error: error.message });
    }
  });

  router.get('/:project/report', (req, res) => {
    const reportPath = layout.join(req.params.project, 'odm_report', 'report.pdf');
    if (!fs.existsSync(reportPath)) return res.status(404).json({ error: 'Reporte no encontrado' });
    res.download(reportPath, `${req.params.project}_report.pdf`);
  });

  router.get('/:project/dsm', (req, res) => {
    const dsmPath = layout.join(req.params.project, 'odm_dem', 'dsm.tif');
    if (!fs.existsSync(dsmPath)) return res.status(404).json({ error: 'DSM no encontrado' });
    res.download(dsmPath, `${req.params.project}_dsm.tif`);
  });

  router.get('/:project/dtm', (req, res) => {
    const dtmPath = layout.join(req.params.project, 'odm_dem', 'dtm.original.tif');
    if (!fs.existsSync(dtmPath)) return res.status(404).json({ error: 'DTM no encontrado' });
    res.download(dtmPath, `${req.params.project}_dtm.tif`);
  });

  return router;
}
