const SUPPORTED_TASKS = new Set(['detection', 'segmentation']);

export class DetectionModelSelection {
  constructor({ model, task, version }) {
    this.model = DetectionModelSelection.requiredIdentifier(model, 'modelo');
    this.task = DetectionModelSelection.requiredIdentifier(task, 'tarea');
    this.version = DetectionModelSelection.requiredIdentifier(version, 'versión');

    if (!SUPPORTED_TASKS.has(this.task)) {
      throw new Error(`Tarea no soportada: ${this.task}`);
    }
  }

  static requiredIdentifier(value, field) {
    const normalized = String(value || '').trim();
    if (!normalized || normalized !== normalized.replace(/[\\/]/g, '')) {
      throw new Error(`La ${field} seleccionada no es válida`);
    }
    return normalized;
  }
}
