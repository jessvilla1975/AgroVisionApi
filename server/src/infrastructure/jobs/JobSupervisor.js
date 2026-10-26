export class JobSupervisor {
  constructor() {
    this.currentProject = null;
    this.isProcessing = false;
    this.odmProcess = null;
    this.projectWatcher = null;
    this.preprocessProcess = null;
    this.stonesDetectionProcess = null;
    this.despoblacionDetectionProcess = null;
    this.modelDetectionProcess = null;
    this.customTrainingProcess = null;
    this.customTrainingStatus = null;
    this.reviewProcess = null;
    this.reviewStatus = null;
    this.deletingProjects = new Set();
    this.pendingDeletions = new Map();
    this.combinedModelDetectionCache = new Map();
  }

  snapshot() {
    return {
      isProcessing: this.isProcessing,
      project: this.currentProject
    };
  }

  isDetectionBusy() {
    return Boolean(
      this.preprocessProcess
      || this.stonesDetectionProcess
      || this.despoblacionDetectionProcess
      || this.modelDetectionProcess
    );
  }

  stop(name) {
    const process = this[name];
    if (!process) return;
    process.kill('SIGTERM');
    this[name] = null;
    if (name === 'odmProcess') this.isProcessing = false;
  }

  stopAllDetections() {
    this.stop('preprocessProcess');
    this.stop('stonesDetectionProcess');
    this.stop('despoblacionDetectionProcess');
    this.stop('modelDetectionProcess');
  }
}
