import fs from 'fs';
import path from 'path';

export class DatasetLayout {
  constructor(datasetsPath, fileSystem = fs) {
    this.datasetsPath = datasetsPath;
    this.fileSystem = fileSystem;
  }

  projectPath(projectName) {
    return path.join(this.datasetsPath, projectName);
  }

  join(projectName, ...segments) {
    return path.join(this.projectPath(projectName), ...segments);
  }

  exists(targetPath) {
    return this.fileSystem.existsSync(targetPath);
  }

  isPolygonTile(name, pattern) {
    return pattern.test(name);
  }

  resolveOrthophotoPath(projectName) {
    const orthophotoDir = this.join(projectName, 'odm_orthophoto');
    const candidates = ['odm_orthophoto.original.tif', 'odm_orthophoto.tif'];
    for (const name of candidates) {
      const fullPath = path.join(orthophotoDir, name);
      if (this.fileSystem.existsSync(fullPath)) return fullPath;
    }
    return path.join(orthophotoDir, candidates[0]);
  }

  resolvePointCloudPath(projectName) {
    const projectDir = this.projectPath(projectName);
    const candidates = [
      path.join(projectDir, 'odm_georeferencing', 'odm_georeferenced_model.laz'),
      path.join(projectDir, 'odm_georeferencing', 'odm_georeferenced_model.las'),
      path.join(projectDir, 'odm_filterpoints', 'point_cloud.ply'),
      path.join(projectDir, 'odm_filterpoints', 'point_cloud.laz'),
      path.join(projectDir, 'odm_filterpoints', 'point_cloud.las'),
      path.join(projectDir, 'opensfm', 'undistorted', 'openmvs', 'scene_dense_dense_filtered.ply'),
      path.join(projectDir, 'opensfm', 'undistorted', 'openmvs', 'scene_dense.ply')
    ];
    return candidates.find((candidate) => this.fileSystem.existsSync(candidate)) || null;
  }

  describePointCloudSource(absPath) {
    const norm = String(absPath || '').replace(/\\/g, '/').toLowerCase();
    if (norm.includes('/odm_georeferencing/') && norm.includes('georeferenced_model')) {
      return { displayTitle: 'Modelo georreferenciado' };
    }
    if (norm.includes('/odm_filterpoints/') && norm.includes('point_cloud')) {
      return { displayTitle: 'Nube de puntos filtrada' };
    }
    if (norm.includes('/openmvs/') && norm.includes('scene_dense_dense_filtered')) {
      return { displayTitle: 'Reconstrucción densa (filtrada)' };
    }
    if (norm.includes('/openmvs/') && norm.includes('scene_dense')) {
      return { displayTitle: 'Reconstrucción densa' };
    }
    return { displayTitle: 'Nube de puntos' };
  }
}
