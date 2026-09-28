export class StartModelDetection {
  constructor(detectionRunner) {
    this.detectionRunner = detectionRunner;
  }

  execute(projectName, body) {
    return this.detectionRunner.startModelDetection(projectName, body);
  }
}

export class StartStonesDetection {
  constructor(detectionRunner) {
    this.detectionRunner = detectionRunner;
  }

  execute(projectName, body) {
    return this.detectionRunner.startStonesDetection(projectName, body);
  }
}

export class StartDespoblacionDetection {
  constructor(detectionRunner) {
    this.detectionRunner = detectionRunner;
  }

  execute(projectName, body) {
    return this.detectionRunner.startDespoblacionDetection(projectName, body);
  }
}

export class GetModelDetectionResult {
  constructor(store) {
    this.store = store;
  }

  execute(projectName) {
    return this.store.readCombined(projectName);
  }
}

export class GetStonesDetectionResult {
  constructor(store) {
    this.store = store;
  }

  execute(projectName) {
    return this.store.readStones(projectName);
  }
}

export class GetDespoblacionResult {
  constructor(store) {
    this.store = store;
  }

  execute(projectName) {
    return this.store.readDespoblacion(projectName);
  }
}

export class ExportModelOverlay {
  constructor(exporter) {
    this.exporter = exporter;
  }

  execute(projectName) {
    return this.exporter.exportModelGeoTiff(projectName);
  }
}

export class ExportStonesOverlay {
  constructor(exporter) {
    this.exporter = exporter;
  }

  execute(projectName) {
    return this.exporter.exportStonesGeoTiff(projectName);
  }
}

export class ClearModelDetections {
  constructor(store) {
    this.store = store;
  }

  execute(projectName) {
    return this.store.clearModelDetections(projectName);
  }
}
