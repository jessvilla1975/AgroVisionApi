import { ProjectName } from '../../domain/project/ProjectName.js';

export class ProjectCatalog {
  constructor(projectRepository) {
    this.projectRepository = projectRepository;
  }

  create(rawName) {
    const name = new ProjectName(rawName).toString();
    return this.projectRepository.create(name);
  }

  rename(rawCurrentName, rawNextName) {
    const currentName = new ProjectName(rawCurrentName).toString();
    const nextName = new ProjectName(rawNextName).toString();
    return this.projectRepository.rename(currentName, nextName);
  }

  list() {
    return this.projectRepository.list();
  }
}
