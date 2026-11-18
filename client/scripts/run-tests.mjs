import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const clientDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vitest = path.join(clientDir, 'node_modules', 'vitest', 'vitest.mjs');

fs.mkdirSync(path.join(clientDir, 'reports'), { recursive: true });

const result = spawnSync(process.execPath, [vitest, 'run'], {
  cwd: clientDir,
  stdio: 'inherit'
});

process.exit(result.status ?? 1);
