export class DeleteProject {
  constructor(projectLifecycle) {
    this.projectLifecycle = projectLifecycle;
  }

  execute(projectName) {
    return this.projectLifecycle.delete(projectName);
  }
}
