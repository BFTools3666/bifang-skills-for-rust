import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { validateMetadata } from '../.agents/skills/bifang-rust-core-review/scripts/check_core_first.mjs';

const workspaceRoot = path.resolve('/tmp/sample-workspace');

function pkg(name, manifestPath, dependencies = []) {
  return {
    id: name,
    name,
    manifest_path: path.join(workspaceRoot, manifestPath),
    targets: [{ kind: ['lib'] }],
    dependencies,
  };
}

test('validateMetadata allows adapter-only and NSHM projects without _core while guarding shared framework domains', () => {
  const nsh = pkg('demo_nsh', 'demo_nsh/demo_nsh/Cargo.toml', [
    { name: 'nsh-core', source: 'registry+x', kind: null },
    { name: 'ext-helper', path: path.join(workspaceRoot, 'demo_nsh/demo_nsh/ext/ext-helper'), kind: null },
  ]);
  const extHelper = pkg('ext-helper', 'demo_nsh/demo_nsh/ext/ext-helper/Cargo.toml', [
    { name: 'nsh-core', source: 'registry+x', kind: null },
  ]);
  const baseMetadata = {
    workspace_root: workspaceRoot,
    workspace_members: ['demo_nsh', 'ext-helper'],
    metadata: {
      'bifang-harness': {
        projects: {
          demo_nsh: { 'project-id': 'demo', interfaces: ['nsh'], 'target-platforms': ['macos'] },
        },
      },
    },
    packages: [nsh, extHelper],
  };
  assert.deepEqual(validateMetadata(baseMetadata, path.join(workspaceRoot, 'demo_nsh')), []);

  const badDomain = pkg('shared_domain', 'framework/shared_domain/Cargo.toml', [
    { name: 'clap', source: 'registry+x', kind: null },
  ]);
  const cli = pkg('demo_cli', 'demo_cli/Cargo.toml', [
    { name: 'clap', source: 'registry+x', kind: null },
    { name: 'shared_domain', path: path.join(workspaceRoot, 'framework/shared_domain'), kind: null },
  ]);
  const domainMetadata = {
    workspace_root: workspaceRoot,
    workspace_members: ['demo_cli', 'shared_domain'],
    metadata: {
      'bifang-harness': {
        projects: {
          demo_cli: { 'project-id': 'demo_cli', interfaces: ['cli'], 'target-platforms': ['macos'] },
        },
      },
    },
    packages: [cli, badDomain],
  };
  const errors = validateMetadata(domainMetadata, path.join(workspaceRoot, 'demo_cli'));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /共享核心 shared_domain 不得经 workspace 路径.*引入接口框架 clap/u);

  badDomain.dependencies = [];
  assert.deepEqual(validateMetadata(domainMetadata, path.join(workspaceRoot, 'demo_cli')), []);
});
