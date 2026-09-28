import pg from 'pg';
import { AuthenticateUser } from '../application/auth/AuthenticateUser.js';
import {
  ClearModelDetections,
  ExportModelOverlay,
  ExportStonesOverlay,
  GetDespoblacionResult,
  GetModelDetectionResult,
  GetStonesDetectionResult,
  StartDespoblacionDetection,
  StartModelDetection,
  StartStonesDetection
} from '../application/detection/DetectionUseCases.js';
import { DetectionModelCatalog } from '../application/detection/DetectionModelCatalog.js';
import { ReplaceOrthophoto } from '../application/project/ReplaceOrthophoto.js';
import { RecordProcessLog } from '../application/logging/RecordProcessLog.js';
import { CancelOdmProcess, StartOdmProcess } from '../application/odm/OdmUseCases.js';
import { CancelPreprocess, StartPreprocess } from '../application/preprocessing/PreprocessUseCases.js';
import { DeleteProject } from '../application/project/DeleteProject.js';
import { ProjectCatalog } from '../application/project/ProjectCatalog.js';
import { EnsureProjectPolygons, SplitProjectTiles } from '../application/tiling/TilingUseCases.js';
import { createModelDefinitions } from '../config/modelDefinitions.js';
import { PostgresUserRepository } from '../infrastructure/auth/PostgresUserRepository.js';
import { CombinedTileComposer } from '../infrastructure/detection/CombinedTileComposer.js';
import { DetectionOverlayExporter } from '../infrastructure/detection/DetectionOverlayExporter.js';
import { DetectionProcessRunner } from '../infrastructure/detection/DetectionProcessRunner.js';
import { FileSystemModelRepository } from '../infrastructure/detection/FileSystemModelRepository.js';
import { ModelDetectionStore } from '../infrastructure/detection/ModelDetectionStore.js';
import { WebSocketEventBus } from '../infrastructure/events/WebSocketEventBus.js';
import { DatasetLayout } from '../infrastructure/filesystem/DatasetLayout.js';
import { JobSupervisor } from '../infrastructure/jobs/JobSupervisor.js';
import { FileSystemProcessLogRepository } from '../infrastructure/logging/FileSystemProcessLogRepository.js';
import { DockerOdmRunner } from '../infrastructure/odm/DockerOdmRunner.js';
import { PythonPreprocessRunner } from '../infrastructure/preprocessing/PythonPreprocessRunner.js';
import { OrthophotoPreviewService } from '../infrastructure/preview/OrthophotoPreviewService.js';
import { ProjectAssetService } from '../infrastructure/project/ProjectAssetService.js';
import { ProjectLifecycle } from '../infrastructure/project/ProjectLifecycle.js';
import { FileSystemProjectRepository } from '../infrastructure/project/FileSystemProjectRepository.js';
import { PythonRuntime } from '../infrastructure/python/PythonRuntime.js';
import { SharpOrthomosaicSplitter } from '../infrastructure/tiling/SharpOrthomosaicSplitter.js';

export function createContainer(config) {
  const pool = new pg.Pool(config.database);
  const userRepository = new PostgresUserRepository(pool);
  const authenticateUser = new AuthenticateUser(userRepository);
  const modelRepository = new FileSystemModelRepository(createModelDefinitions(config.projectRoot));
  const projectRepository = new FileSystemProjectRepository(config.datasetsPath);
  const processLogRepository = new FileSystemProcessLogRepository(config.logsPath);
  const recordProcessLog = new RecordProcessLog(processLogRepository);
  const modelCatalog = new DetectionModelCatalog(modelRepository);
  const projectCatalog = new ProjectCatalog(projectRepository);

  const eventBus = new WebSocketEventBus();
  const jobs = new JobSupervisor();
  const layout = new DatasetLayout(config.datasetsPath);
  const pythonRuntime = new PythonRuntime(config.detectionPython);
  const splitter = new SharpOrthomosaicSplitter({ layout, eventBus, config });
  const previewService = new OrthophotoPreviewService({ layout });
  const preprocessRunner = new PythonPreprocessRunner({
    config, layout, jobs, eventBus, pythonRuntime, recordProcessLog
  });
  const odmRunner = new DockerOdmRunner({ config, layout, jobs, eventBus, splitter });
  const projectLifecycle = new ProjectLifecycle({ layout, jobs, eventBus, odmRunner });
  const assets = new ProjectAssetService({ config, layout, pythonRuntime, recordProcessLog });
  const store = new ModelDetectionStore({ layout, jobs });
  const composer = new CombinedTileComposer({ layout, store });
  const detectionRunner = new DetectionProcessRunner({
    config, layout, jobs, eventBus, pythonRuntime, modelCatalog, splitter, previewService, store, recordProcessLog
  });
  const overlayExporter = new DetectionOverlayExporter({ layout, config, pythonRuntime, store });
  const replaceOrthophoto = new ReplaceOrthophoto({ layout, splitter, eventBus, config });

  return {
    config,
    pool,
    userRepository,
    authenticateUser,
    modelCatalog,
    projectCatalog,
    recordProcessLog,
    eventBus,
    jobs,
    layout,
    pythonRuntime,
    splitter,
    previewService,
    preprocessRunner,
    odmRunner,
    assets,
    store,
    composer,
    detectionRunner,
    overlayExporter,
    projectLifecycle,
    replaceOrthophoto,
    deleteProject: new DeleteProject(projectLifecycle),
    splitProjectTiles: new SplitProjectTiles(splitter, config),
    ensureProjectPolygons: new EnsureProjectPolygons(layout, splitter, config),
    startPreprocess: new StartPreprocess(preprocessRunner),
    cancelPreprocess: new CancelPreprocess(preprocessRunner),
    startOdmProcess: new StartOdmProcess(odmRunner),
    cancelOdmProcess: new CancelOdmProcess(odmRunner),
    startModelDetection: new StartModelDetection(detectionRunner),
    startStonesDetection: new StartStonesDetection(detectionRunner),
    startDespoblacionDetection: new StartDespoblacionDetection(detectionRunner),
    getModelDetectionResult: new GetModelDetectionResult(store),
    getStonesDetectionResult: new GetStonesDetectionResult(store),
    getDespoblacionResult: new GetDespoblacionResult(store),
    exportModelOverlay: new ExportModelOverlay(overlayExporter),
    exportStonesOverlay: new ExportStonesOverlay(overlayExporter),
    clearModelDetections: new ClearModelDetections(store)
  };
}
