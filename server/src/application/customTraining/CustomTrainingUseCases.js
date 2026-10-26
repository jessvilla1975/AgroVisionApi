export class BrowseTrainingFolder {
  constructor(service) {
    this.service = service;
  }

  execute(folder) {
    return this.service.browse(folder);
  }
}

export class InspectTrainingDataset {
  constructor(service) {
    this.service = service;
  }

  execute(folder) {
    return this.service.inspect(folder);
  }
}

export class GetCustomTrainingStatus {
  constructor(service) {
    this.service = service;
  }

  execute() {
    return this.service.getStatus();
  }
}

export class GetCustomTrainingOptions {
  constructor(service) {
    this.service = service;
  }

  execute() {
    return this.service.options();
  }
}

export class StartCustomTraining {
  constructor(service) {
    this.service = service;
  }

  execute(config) {
    return this.service.start(config);
  }
}

export class DismissCustomTraining {
  constructor(service) {
    this.service = service;
  }

  execute() {
    return this.service.dismiss();
  }
}

export class CancelCustomTraining {
  constructor(service) {
    this.service = service;
  }

  execute() {
    return this.service.cancel();
  }
}
