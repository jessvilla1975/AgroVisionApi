import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(path.join(serverDir, 'reports'), { recursive: true });

function groupJUnit(xml) {
  const cases = [...xml.matchAll(/<testcase\b[\s\S]*?\/>|<testcase\b[\s\S]*?<\/testcase>/g)].map((match) => match[0]);
  const groups = new Map();
  for (const testcase of cases) {
    const file = testcase.match(/\bfile="([^"]*)"/)?.[1] || 'test';
    const name = file.split(/[/\\]/).pop();
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(testcase);
  }
  let tests = 0;
  let failures = 0;
  let time = 0;
  const suites = [];
  for (const [name, items] of groups) {
    const suiteFailures = items.filter((item) => /<failure\b|<error\b/.test(item)).length;
    const suiteTime = items.reduce((sum, item) => sum + Number(item.match(/\btime="([^"]+)"/)?.[1] || 0), 0);
    tests += items.length;
    failures += suiteFailures;
    time += suiteTime;
    suites.push(
      `  <testsuite name="${name}" tests="${items.length}" failures="${suiteFailures}" errors="0" skipped="0" time="${suiteTime.toFixed(6)}">\n    ${items.join('\n    ')}\n  </testsuite>`
    );
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="node:test" tests="${tests}" failures="${failures}" errors="0" time="${time.toFixed(3)}">\n${suites.join('\n')}\n</testsuites>\n`;
}

const result = spawnSync(process.execPath, [
  '--test',
  '--test-reporter=spec',
  '--test-reporter=junit',
  '--test-reporter=tap',
  '--test-reporter-destination=stdout',
  '--test-reporter-destination=reports/junit.xml',
  '--test-reporter-destination=reports/tap.txt'
], {
  cwd: serverDir,
  stdio: 'inherit'
});

const junitPath = path.join(serverDir, 'reports', 'junit.xml');
if (fs.existsSync(junitPath)) {
  fs.writeFileSync(junitPath, groupJUnit(fs.readFileSync(junitPath, 'utf8')));
}

process.exit(result.status ?? 1);
