import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assertDependencyLocks, readDependencyLockPolicy } from '../.agents/skills/bifang-rust-dependency-review/scripts/project_lock_policy.mjs';

test('project_lock_policy supports both standalone Git root and Monorepo Workspace member', t => {
  const workspace = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'bifang-rust-lock-test-'));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  const git = (...args) => {
    const result = spawnSync('git', ['-C', workspace, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  git('init', '--quiet', '--initial-branch=main');
  fs.writeFileSync(path.join(workspace, 'workspace.json'), JSON.stringify({
    schemaVersion: 1, name: 'Demo', repository: 'monorepo', projects: [{ id: 'demo_tauri', directory: 'demo_tauri' }],
  }));
  const member = path.join(workspace, 'demo_tauri');
  fs.mkdirSync(path.join(member, 'demo_core/src'), { recursive: true });
  fs.writeFileSync(path.join(member, 'Cargo.toml'), [
    '[workspace]',
    'members = ["demo_core"]',
    'resolver = "2"',
    '',
    '[workspace.metadata.agent-first-harness]',
    'dependency-lock-policy = "tracked"',
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(member, 'demo_core/Cargo.toml'), '[package]\nname = "demo_core"\nversion = "0.1.0"\nedition = "2024"\n');
  fs.writeFileSync(path.join(member, 'demo_core/src/lib.rs'), 'pub fn ping() -> bool { true }\n');
  fs.writeFileSync(path.join(member, 'Cargo.lock'), '# lock\nversion = 4\n');
  git('add', 'workspace.json', 'demo_tauri/Cargo.toml', 'demo_tauri/Cargo.lock', 'demo_tauri/demo_core');

  assert.equal(readDependencyLockPolicy(member), 'tracked');
  const checked = assertDependencyLocks(member, { rustTestManifests: ['Cargo.toml'] });
  assert.deepEqual(checked, { policy: 'tracked', locks: ['Cargo.lock'] });
});
