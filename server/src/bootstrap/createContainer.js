import { DetectionModelCatalog } from '../application/detection/DetectionModelCatalog.js';
import { ProjectCatalog } from '../application/project/ProjectCatalog.js';
import { createModelDefinitions } from '../config/modelDefinitions.js';
import { FileSystemModelRepository } from '../infrastructure/detection/FileSystemModelRepository.js';
import { FileSystemProjectRepository } from '../infrastructure/project/FileSystemProjectRepository.js';

export function createContainer({ projectRoot, datasetsPath }) {
  const modelRepository = new FileSystemModelRepository(createModelDefinitions(projectRoot));
  const projectRepository = new FileSystemProjectRepository(datasetsPath);

  return {
    modelCatalog: new DetectionModelCatalog(modelRepository),
    projectCatalog: new ProjectCatalog(projectRepository)
  };
}
