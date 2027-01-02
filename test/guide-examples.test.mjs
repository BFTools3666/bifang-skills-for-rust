import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { deviceTarget } from './cargo-regression.mjs';

test('Rust guide examples compile and exercise their assertions in an empty crate', t => {
  const cwd = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rust-guide-')));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  fs.mkdirSync(path.join(cwd, 'tests'));
  for (const [skill, file] of [
    ['best-practices', 'singleflight'], ['best-practices', 'task_handoff'],
    ['file-operations', 'directory_identity'],
  ]) {
    const dir = path.join(import.meta.dirname, '../.agents/skills/bifang-rust-' + skill, 'references/examples');
    fs.copyFileSync(path.join(dir, file + '.rs'), path.join(cwd, 'tests', file + '.rs'));
  }
  fs.writeFileSync(path.join(cwd, 'Cargo.toml'),
    '[package]\nname = "bifang-guide-examples"\nversion = "0.0.0"\nedition = "2024"\n');
  deviceTarget(cwd);
  const result = execFileSync('cargo', ['test', '--offline', '--tests', '--quiet'], {
    cwd, encoding: 'utf8', env: { ...process.env, LANG: 'C' },
  });
  assert.deepEqual([...result.matchAll(/test result: ok\. (\d+) passed/gu)].map(m => Number(m[1])).sort(),
    [process.platform === 'win32' ? 2 : 1, 3, 3]);
});
