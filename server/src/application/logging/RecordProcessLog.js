import { ProcessLogEntry } from '../../domain/logging/ProcessLogEntry.js';

export class RecordProcessLog {
  constructor(processLogRepository) {
    this.processLogRepository = processLogRepository;
  }

  execute({ source, level, message, project }) {
    const entry = new ProcessLogEntry({ source, level, message, project });
    this.processLogRepository.append(entry);
    return entry;
  }
}
