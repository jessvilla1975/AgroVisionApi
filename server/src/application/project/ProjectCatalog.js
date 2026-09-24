import { ProjectName } from '../../domain/project/ProjectName.js';

export class ProjectCatalog {
  constructor(projectRepository) {
    this.projectRepository = projectRepository;
  }

  create(rawName) {
    const name = new ProjectName(rawName).toString();
    return this.projectRepository.create(name);
  }

  list() {
    return this.projectRepository.list();
  }
}
