import fs from 'fs';
import path from 'path';

const IMAGE_FILE = /\.(jpg|jpeg|png|tif|tiff)$/i;
const TILE_FILE = /\.(jpg|jpeg|png)$/i;

export class FileSystemProjectRepository {
  constructor(datasetsPath, fileSystem = fs) {
    this.datasetsPath = datasetsPath;
    this.fileSystem = fileSystem;
  }

  create(name) {
    const projectPath = path.join(this.datasetsPath, name);
    this.fileSystem.mkdirSync(projectPath, { recursive: true });
    return { name, path: projectPath };
  }

  list() {
    if (!this.fileSystem.existsSync(this.datasetsPath)) return [];
    return this.fileSystem.readdirSync(this.datasetsPath, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.includes('.__deleting_'))
      .map((entry) => this.describe(entry.name));
  }

  describe(name) {
    const projectPath = path.join(this.datasetsPath, name);
    const imagesPath = path.join(projectPath, 'images');
    const orthophotoPath = path.join(projectPath, 'odm_orthophoto');
    const polygonPath = path.join(projectPath, 'poligonos');
    return {
      name,
      hasImages: this.hasMatchingFile(imagesPath, IMAGE_FILE),
      hasOrtho: ['odm_orthophoto.original.tif', 'odm_orthophoto.tif']
        .some((filename) => this.fileSystem.existsSync(path.join(orthophotoPath, filename))),
      hasPolygons: this.hasMatchingFile(polygonPath, TILE_FILE)
    };
  }

  hasMatchingFile(directory, pattern) {
    return this.fileSystem.existsSync(directory) &&
      this.fileSystem.readdirSync(directory).some((filename) => pattern.test(filename));
  }
}
