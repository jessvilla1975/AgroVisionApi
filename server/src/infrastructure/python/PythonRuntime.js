import path from 'node:path';
import fs from 'fs';
import { spawn } from 'child_process';

function pythonFailureMessage(stdout, stderr, code) {
  const lines = String(stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  for (const line of [...lines].reverse()) {
    if (!line.startsWith('{')) continue;
    try {
      const parsed = JSON.parse(line);
      if (parsed?.error) return parsed.error;
    } catch {
      /* stdout may include progress text */
    }
  }
  const text = `${stderr}\n${stdout}`;
  const missing = text.match(/ModuleNotFoundError: No module named ['"]([^'"]+)['"]/);
  if (missing) {
    return `Falta la dependencia Python '${missing[1]}' en el entorno de detección.`;
  }
  if (/Traceback \(most recent call last\)/.test(text)) {
    return 'El proceso de Python no pudo completar la operación.';
  }
  return stderr.trim() || stdout.trim() || `Python exited with code ${code}`;
}

export class PythonRuntime {
  constructor(pythonExecutable) {
    this.pythonExecutable = pythonExecutable;
  }

  isAvailable() {
    const looksLikePath = path.isAbsolute(this.pythonExecutable)
      || this.pythonExecutable.includes('/')
      || this.pythonExecutable.includes('\\');
    return !looksLikePath || fs.existsSync(this.pythonExecutable);
  }

  spawn(args, { shell = false } = {}) {
    let executable = this.pythonExecutable;
    if (process.platform === 'win32' && !shell && !/[\\/]/.test(executable) && !executable.toLowerCase().endsWith('.exe')) {
      executable = `${executable}.exe`;
    }
    return spawn(executable, args, {
      shell,
      windowsHide: true,
      env: { ...process.env, PYTHONUNBUFFERED: '1' }
    });
  }

  spawnScript(scriptPath, args = []) {
    return this.spawn([scriptPath, ...args]);
  }

  runToCompletion(scriptPath, args = []) {
    return new Promise((resolve, reject) => {
      const proc = this.spawnScript(scriptPath, args);
      let stdout = '';
      let stderr = '';
      proc.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
      proc.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code === 0) resolve({ stdout, stderr });
        else reject(new Error(pythonFailureMessage(stdout, stderr, code)));
      });
    });
  }
}

export function consumeJsonLines(chunk, buffer, onMessage) {
  const next = buffer + chunk.toString();
  const lines = next.split('\n');
  const rest = lines.pop();
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      onMessage(JSON.parse(line));
    } catch {
      onMessage({ type: 'raw', line });
    }
  }
  return rest;
}
