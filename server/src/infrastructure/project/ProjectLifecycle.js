import fs from 'fs';
import path from 'path';
import { removeDirRobust, sleep } from '../filesystem/DirectoryCleanup.js';

export class ProjectLifecycle {
  constructor({ layout, jobs, eventBus, odmRunner }) {
    this.layout = layout;
    this.jobs = jobs;
    this.eventBus = eventBus;
    this.odmRunner = odmRunner;
  }

  async delete(projectName) {
    if (!projectName) {
      const error = new Error('Nombre de proyecto requerido');
      error.status = 400;
      throw error;
    }
    const projectDir = this.layout.projectPath(projectName);
    if (!fs.existsSync(projectDir)) {
      const error = new Error('Proyecto no encontrado');
      error.status = 404;
      throw error;
    }

    this.jobs.deletingProjects.add(projectName);
    if (this.jobs.currentProject === projectName) this.jobs.currentProject = null;

    try {
      await this.odmRunner.stopProjectActivity(projectName);
      await sleep(500);
      await removeDirRobust(projectDir);
      this.jobs.deletingProjects.delete(projectName);
      return { ok: true, project: projectName };
    } catch {
      this.scheduleDeferredDeletion(projectDir, projectName);
      return {
        ok: true,
        project: projectName,
        pending: true,
        message: 'El proyecto se eliminará en unos segundos cuando el servidor libere los archivos.'
      };
    }
  }

  scheduleDeferredDeletion(dirPath, project) {
    if (this.jobs.pendingDeletions.has(dirPath)) return;
    const task = { attempts: 0, project, dirPath };
    this.jobs.pendingDeletions.set(dirPath, task);
    const interval = setInterval(async () => {
      task.attempts += 1;
      try {
        await removeDirRobust(dirPath, 4);
        this.jobs.pendingDeletions.delete(dirPath);
        this.jobs.deletingProjects.delete(project);
        if (this.jobs.currentProject === project) this.jobs.currentProject = null;
        clearInterval(interval);
        this.eventBus.emit('project_deleted', { project });
      } catch {
        if (task.attempts >= 20) {
          this.jobs.pendingDeletions.delete(dirPath);
          this.jobs.deletingProjects.delete(project);
          clearInterval(interval);
        }
      }
    }, 2000);
  }

  async cleanupPendingDeletionsOnStartup() {
    if (!fs.existsSync(this.layout.datasetsPath)) return;
    for (const entry of fs.readdirSync(this.layout.datasetsPath, { withFileTypes: true })) {
      if (!entry.isDirectory() || !entry.name.includes('.__deleting_')) continue;
      try {
        await removeDirRobust(path.join(this.layout.datasetsPath, entry.name), 4);
      } catch { /* retry on next boot */ }
    }
  }
}
