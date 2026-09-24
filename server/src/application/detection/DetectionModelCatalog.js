import { DetectionModelSelection } from '../../domain/detection/DetectionModelSelection.js';

export class DetectionModelCatalog {
  constructor(modelRepository) {
    this.modelRepository = modelRepository;
  }

  list() {
    return this.modelRepository.list();
  }

  resolve(selectionData) {
    const selection = new DetectionModelSelection(selectionData);
    return {
      ...selection,
      path: this.modelRepository.resolve(selection),
      label: this.modelRepository.labelFor(selection.model),
      color: this.modelRepository.colorFor(selection.model)
    };
  }
}
