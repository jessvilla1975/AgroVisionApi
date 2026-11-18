import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const result = spawnSync('npx', ['--yes', 'xunit-viewer', '--results=reports/junit.xml', '--output=reports/junit.html'], {
  cwd: dir,
  stdio: 'inherit',
  shell: true
});

const htmlPath = path.join(dir, 'reports', 'junit.html');
if (fs.existsSync(htmlPath)) {
  const html = fs.readFileSync(htmlPath, 'utf8').replace(
    '{passed:!1,skipped:!1,unknown:!0,failure:!0,error:!0}',
    '{passed:!0,skipped:!0,unknown:!0,failure:!0,error:!0}'
  );
  fs.writeFileSync(htmlPath, html);
}

process.exit(result.status ?? 1);
