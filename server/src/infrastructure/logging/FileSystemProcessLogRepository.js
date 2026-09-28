import fs from 'fs';
import path from 'path';

function sanitizeSegment(value) {
  const normalized = String(value || '')
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 80);
  return normalized || '_global';
}

export class FileSystemProcessLogRepository {
  constructor(logsRoot, fileSystem = fs) {
    this.logsRoot = logsRoot;
    this.fileSystem = fileSystem;
  }

  append(entry) {
    const sourceDir = path.join(this.logsRoot, sanitizeSegment(entry.source));
    this.fileSystem.mkdirSync(sourceDir, { recursive: true });
    const filePath = path.join(sourceDir, `${sanitizeSegment(entry.project || '_global')}.log`);
    const line = `${entry.occurredAt.toISOString()} [${entry.level.toUpperCase()}] ${entry.message}\n`;
    this.fileSystem.appendFileSync(filePath, line, 'utf8');
    return filePath;
  }
}
