const LEVELS = new Set(['debug', 'info', 'warn', 'error']);

export class ProcessLogEntry {
  constructor({ source, level = 'info', message, project = null, occurredAt = new Date() }) {
    const normalizedSource = String(source || '').trim();
    const normalizedMessage = String(message || '').trim();
    const normalizedLevel = String(level || 'info').trim().toLowerCase();
    const normalizedProject = project == null ? null : String(project).trim() || null;

    if (!normalizedSource) throw new Error('Origen de log requerido');
    if (!normalizedMessage) throw new Error('Mensaje de log requerido');
    if (!LEVELS.has(normalizedLevel)) throw new Error('Nivel de log no permitido');

    this.source = normalizedSource;
    this.level = normalizedLevel;
    this.message = normalizedMessage;
    this.project = normalizedProject;
    this.occurredAt = occurredAt instanceof Date ? occurredAt : new Date(occurredAt);
  }
}
