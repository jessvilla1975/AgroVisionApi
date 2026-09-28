import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import sharp from 'sharp';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clearReadonlyRecursive(targetPath) {
  if (!fs.existsSync(targetPath)) return;
  try {
    const mode = fs.statSync(targetPath).isDirectory() ? 0o777 : 0o666;
    fs.chmodSync(targetPath, mode);
  } catch { /* ignore */ }
  if (!fs.statSync(targetPath).isDirectory()) return;
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    clearReadonlyRecursive(path.join(targetPath, entry.name));
  }
}

function removeDirWindows(dirPath) {
  return new Promise((resolve, reject) => {
    const proc = spawn('cmd.exe', ['/d', '/s', '/c', `rd /s /q "${dirPath}"`]);
    proc.on('close', () => {
      if (!fs.existsSync(dirPath)) resolve();
      else reject(new Error('No se pudo eliminar con rd /s /q'));
    });
    proc.on('error', reject);
  });
}

export async function removeDirRobust(dirPath, retries = 8) {
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      if (!fs.existsSync(dirPath)) return;
      sharp.cache(false);
      clearReadonlyRecursive(dirPath);
      fs.rmSync(dirPath, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
      return;
    } catch {
      if (attempt === retries - 1) break;
      await sleep(600 * (attempt + 1));
    }
  }

  if (process.platform === 'win32' && fs.existsSync(dirPath)) {
    try {
      sharp.cache(false);
      clearReadonlyRecursive(dirPath);
      await removeDirWindows(dirPath);
      return;
    } catch { /* fall through */ }
  }

  if (fs.existsSync(dirPath)) {
    throw new Error(fs.statSync(dirPath).isDirectory()
      ? `No se pudo eliminar la carpeta ${dirPath}`
      : `No se pudo eliminar ${dirPath}`);
  }
}

export function stopDockerContainersForProject(projectName) {
  return new Promise((resolve) => {
    const proc = spawn('docker', ['ps', '--format', '{{.ID}}\t{{.Command}}'], { shell: true });
    let output = '';
    proc.stdout.on('data', (data) => { output += data; });
    proc.on('close', () => {
      const needle = projectName.toLowerCase();
      const ids = output.split('\n')
        .filter((line) => line.toLowerCase().includes(needle))
        .map((line) => line.split('\t')[0]?.trim())
        .filter(Boolean);
      if (!ids.length) return resolve();
      const stop = spawn('docker', ['stop', ...ids], { shell: true });
      stop.on('close', () => resolve());
      stop.on('error', () => resolve());
    });
    proc.on('error', () => resolve());
  });
}

export { sleep };
