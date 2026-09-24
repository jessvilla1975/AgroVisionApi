export class ProjectName {
  constructor(value) {
    const normalized = String(value || '').trim();
    if (!normalized) throw new Error('Nombre de proyecto requerido');
    if (normalized.length > 100) throw new Error('El nombre no puede superar 100 caracteres');
    if (!/^[\p{L}\p{N}_. -]+$/u.test(normalized) || normalized.includes('..')) {
      throw new Error('El nombre del proyecto contiene caracteres no permitidos');
    }
    this.value = normalized;
  }

  toString() {
    return this.value;
  }
}
