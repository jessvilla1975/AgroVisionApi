import fs from 'fs';
import path from 'path';

export class FileSystemModelRepository {
  constructor(definitions, fileSystem = fs) {
    this.definitions = definitions;
    this.fileSystem = fileSystem;
  }

  list() {
    return Object.entries(this.definitions).map(([id, model]) => {
      const tasks = {};
      for (const [task, taskConfig] of Object.entries(model.tasks)) {
        tasks[task] = this.versionsIn(taskConfig);
      }
      return {
        id,
        label: model.label,
        color: model.color,
        tasks,
        available: Object.values(tasks).some((versions) => versions.length > 0)
      };
    });
  }

  resolve({ model, task, version }) {
    const taskConfig = this.definitions[model]?.tasks?.[task];
    if (!taskConfig) throw new Error('El modelo o tarea seleccionada no está disponible');
    const { runsDirectory, directModels } = this.normalizeTaskConfig(taskConfig);
    const directPath = directModels[version];
    if (directPath && this.fileSystem.existsSync(directPath)) return directPath;
    const modelPath = path.join(runsDirectory, version, 'weights', 'best.pt');
    if (!this.fileSystem.existsSync(modelPath)) {
      throw new Error('La versión seleccionada no está disponible');
    }
    return modelPath;
  }

  labelFor(modelId) {
    return this.definitions[modelId]?.label || modelId;
  }

  colorFor(modelId) {
    return this.definitions[modelId]?.color || '#e6194b';
  }

  versionsIn(taskConfig) {
    const { runsDirectory, directModels } = this.normalizeTaskConfig(taskConfig);
    const directVersions = Object.entries(directModels)
      .filter(([, modelPath]) => this.fileSystem.existsSync(modelPath))
      .map(([version]) => version);
    const runVersions = this.fileSystem.existsSync(runsDirectory)
      ? this.fileSystem.readdirSync(runsDirectory, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() &&
          this.fileSystem.existsSync(path.join(runsDirectory, entry.name, 'weights', 'best.pt')))
        .map((entry) => entry.name)
      : [];
    return [...new Set([...directVersions, ...runVersions])]
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  }

  normalizeTaskConfig(taskConfig) {
    if (typeof taskConfig === 'string') {
      return { runsDirectory: taskConfig, directModels: {} };
    }
    return {
      runsDirectory: taskConfig.runsDirectory || '',
      directModels: taskConfig.directModels || {}
    };
  }
}
