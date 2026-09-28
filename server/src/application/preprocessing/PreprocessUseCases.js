export class StartPreprocess {
  constructor(preprocessRunner) {
    this.preprocessRunner = preprocessRunner;
  }

  execute(projectName, settings) {
    return this.preprocessRunner.start(projectName, settings);
  }
}

export class CancelPreprocess {
  constructor(preprocessRunner) {
    this.preprocessRunner = preprocessRunner;
  }

  execute(projectName) {
    return this.preprocessRunner.cancel(projectName);
  }
}
