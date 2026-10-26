export class ListModelResults {
  constructor(repository) {
    this.repository = repository;
  }

  execute() {
    return this.repository.list();
  }
}

export class GetModelReview {
  constructor(service) {
    this.service = service;
  }

  execute(category, task, runName) {
    return this.service.getReview(category, task, runName);
  }
}

export class StartModelReview {
  constructor(service) {
    this.service = service;
  }

  execute(category, task, runName) {
    return this.service.start(category, task, runName);
  }
}

export class CancelModelReview {
  constructor(service) {
    this.service = service;
  }

  execute() {
    return this.service.cancel();
  }
}

export class GetModelRunDetail {
  constructor(repository) {
    this.repository = repository;
  }

  execute(category, task, runName) {
    const run = this.repository.detail(category, task, runName);
    if (!run) {
      const error = new Error('Entrenamiento no encontrado.');
      error.status = 404;
      throw error;
    }
    return run;
  }
}
