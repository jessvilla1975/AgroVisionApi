import { resolveOdmQuality } from '../../domain/odm/OdmQuality.js';

export class StartOdmProcess {
  constructor(odmRunner) {
    this.odmRunner = odmRunner;
  }

  execute(projectName, rawQuality) {
    const qualityKey = resolveOdmQuality(rawQuality);
    return this.odmRunner.start(projectName, qualityKey);
  }
}

export class CancelOdmProcess {
  constructor(odmRunner) {
    this.odmRunner = odmRunner;
  }

  execute() {
    return this.odmRunner.cancel();
  }
}
