import fs from 'fs';
import os from 'os';
import path from 'path';

function resolveTrainingPython(explicit, detectionPython) {
  if (explicit) return explicit;
  const gpuEnv = path.join(os.homedir(), 'miniconda3', 'envs', 'weeds-gpu', 'python.exe');
  return fs.existsSync(gpuEnv) ? gpuEnv : detectionPython;
}

export function loadConfig({ serverDir, projectRoot }) {
  const {
    DB_HOST = 'localhost',
    DB_PORT = '5432',
    DB_NAME = 'agrovision',
    DB_USER = 'agrovision_user',
    DB_PASSWORD = 'agrovision_pass',
    PORT = '4000',
    DETECTION_PYTHON = 'python',
    TRAINING_PYTHON,
    ODM_DOCKER_IMAGE = 'agrovision-local:v1.0.0',
    DATASETS_PATH
  } = process.env;

  return {
    serverDir,
    projectRoot,
    port: Number(PORT),
    datasetsPath: DATASETS_PATH ? path.resolve(DATASETS_PATH) : path.resolve('../datasets'),
    logsPath: path.join(projectRoot, 'logs'),
    detectionPython: DETECTION_PYTHON,
    trainingPython: resolveTrainingPython(TRAINING_PYTHON, DETECTION_PYTHON),
    odmDockerImage: ODM_DOCKER_IMAGE,
    stonesModelPath: path.join(serverDir, 'models', 'stones', 'best.pt'),
    scripts: {
      preprocess: path.join(serverDir, 'preprocess.py'),
      customTrain: path.join(serverDir, 'custom_train.py'),
      reviewPredictions: path.join(serverDir, 'review_predictions.py'),
      detectStones: path.join(serverDir, 'detect_stones.py'),
      detectDespoblacion: path.join(serverDir, 'detect_despoblacion.py'),
      makeOverlayTif: path.join(serverDir, 'make_overlay_tif.py'),
      orthophotoBounds: path.join(serverDir, 'orthophoto_bounds.py'),
      pointcloudPreview: path.join(serverDir, 'pointcloud_preview.py'),
      pointcloudSample: path.join(serverDir, 'pointcloud_export_sample.py')
    },
    database: {
      host: DB_HOST,
      port: Number(DB_PORT),
      database: DB_NAME,
      user: DB_USER,
      password: DB_PASSWORD
    },
    tiling: {
      defaultTileSize: 2048,
      defaultTileFormat: 'png',
      minContentRatio: 0.05,
      polygonTilePattern: /\.(jpg|jpeg|png)$/i
    },
    pointCloudSampleMax: 200_000,
    upload: {
      maxPhotoFiles: 5000,
      maxPhotoBytes: 200 * 1024 * 1024,
      maxOrthophotoBytes: 10 * 1024 * 1024 * 1024
    }
  };
}
