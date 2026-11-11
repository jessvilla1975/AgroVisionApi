import fs from 'fs';
import path from 'path';
import cors from 'cors';
import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import sharp from 'sharp';
import { createAuthRouter } from '../interfaces/http/authRouter.js';
import { createDetectionCatalogRouter } from '../interfaces/http/detectionCatalogRouter.js';
import { createDetectionRouter } from '../interfaces/http/detectionRouter.js';
import { createOdmControlRouter, createOdmStartRouter } from '../interfaces/http/odmRouter.js';
import { createPreprocessRouter } from '../interfaces/http/preprocessRouter.js';
import { createProjectAssetsRouter } from '../interfaces/http/projectAssetsRouter.js';
import { createProjectCatalogRouter } from '../interfaces/http/projectCatalogRouter.js';
import { createProjectLifecycleRouter } from '../interfaces/http/projectLifecycleRouter.js';
import { createTilingRouter } from '../interfaces/http/tilingRouter.js';
import { createModelResultsRouter } from '../interfaces/http/modelResultsRouter.js';
import { createCustomTrainingRouter } from '../interfaces/http/customTrainingRouter.js';
import { createUploaders } from '../infrastructure/http/createUploaders.js';

export function createApp(container) {
  sharp.cache(false);
  const app = express();
  const httpServer = createServer(app);
  const wss = new WebSocketServer({ server: httpServer });
  container.eventBus.attach(wss);

  const {
    config, layout, jobs, authenticateUser, modelCatalog, projectCatalog,
    odmRunner, deleteProject
  } = container;
  const { photoUpload, orthophotoUpload } = createUploaders({ layout, config });

  app.use(cors());
  app.use(express.json());
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });
  app.param('project', (req, res, next, project) => {
    if (jobs.deletingProjects.has(project) && req.method !== 'DELETE') {
      return res.status(409).json({ error: 'Proyecto en proceso de eliminación' });
    }
    next();
  });
  app.use('/api/auth', createAuthRouter(authenticateUser));
  app.use('/api/detection', createDetectionCatalogRouter(modelCatalog));
  app.use('/api/projects', createProjectCatalogRouter(
    projectCatalog,
    (projectName) => { jobs.currentProject = projectName; },
    (previousName, nextName) => {
      if (jobs.currentProject === previousName) jobs.currentProject = nextName;
    },
    async (previousName) => {
      if (jobs.currentProject !== previousName) return;
      await odmRunner.stopProjectActivity(previousName);
      sharp.cache(false);
    }
  ));
  app.use('/api/projects', createProjectLifecycleRouter({ deleteProject, jobs }));
  app.use('/api/projects', createProjectAssetsRouter({
    layout,
    jobs,
    assets: container.assets,
    previewService: container.previewService,
    photoUpload,
    orthophotoUpload,
    replaceOrthophoto: container.replaceOrthophoto,
    config
  }));
  app.use('/api/projects', createTilingRouter({
    layout,
    splitProjectTiles: container.splitProjectTiles,
    ensureProjectPolygons: container.ensureProjectPolygons,
    splitter: container.splitter
  }));
  app.use('/api/projects', createPreprocessRouter({
    layout,
    startPreprocess: container.startPreprocess,
    cancelPreprocess: container.cancelPreprocess,
    preprocessRunner: container.preprocessRunner
  }));
  app.use('/api/model-results', createModelResultsRouter({
    repository: container.modelResults,
    listModelResults: container.listModelResults,
    getModelRunDetail: container.getModelRunDetail,
    getModelReview: container.getModelReview,
    startModelReview: container.startModelReview,
    cancelModelReview: container.cancelModelReview
  }));
  app.use('/api/entrenamiento', createCustomTrainingRouter({
    browseTrainingFolder: container.browseTrainingFolder,
    inspectTrainingDataset: container.inspectTrainingDataset,
    getCustomTrainingStatus: container.getCustomTrainingStatus,
    getCustomTrainingOptions: container.getCustomTrainingOptions,
    startCustomTraining: container.startCustomTraining,
    cancelCustomTraining: container.cancelCustomTraining,
    dismissCustomTraining: container.dismissCustomTraining
  }));
  app.use('/api/projects', createOdmStartRouter({ startOdmProcess: container.startOdmProcess }));
  app.use('/api/projects', createDetectionRouter({
    store: container.store,
    composer: container.composer,
    startModelDetection: container.startModelDetection,
    startStonesDetection: container.startStonesDetection,
    startDespoblacionDetection: container.startDespoblacionDetection,
    getModelDetectionResult: container.getModelDetectionResult,
    getStonesDetectionResult: container.getStonesDetectionResult,
    getDespoblacionResult: container.getDespoblacionResult,
    exportModelOverlay: container.exportModelOverlay,
    exportStonesOverlay: container.exportStonesOverlay,
    clearModelDetections: container.clearModelDetections
  }));
  app.use('/api/process', createOdmControlRouter({
    cancelOdmProcess: container.cancelOdmProcess,
    jobs
  }));

  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'connected', ...jobs.snapshot() }));
  });

  const clientDist = path.join(config.projectRoot, 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  return {
    app,
    httpServer,
    listen() {
      return new Promise((resolve) => {
        httpServer.listen(config.port, '0.0.0.0', () => {
          console.log(`AgroVision Server running on http://0.0.0.0:${config.port}`);
          console.log(`PostgreSQL conectado en ${config.database.host}:${config.database.port}/${config.database.database}`);
          console.log('Usuario inicial disponible: admin/admin');
          container.projectLifecycle.cleanupPendingDeletionsOnStartup().catch(() => {});
          resolve();
        });
      });
    }
  };
}
