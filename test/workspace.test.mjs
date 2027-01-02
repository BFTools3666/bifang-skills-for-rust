import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { workspaceDependencyKeys, workspaceDependencyUsage } from '../.agents/skills/bifang-rust-core/scripts/workspace-dependencies.mjs';
import { dependencyViolations, initialize, renderVersion, updateWorkspaceLock, workspace } from '../.agents/skills/bifang-rust-core/scripts/workspace.mjs';

test('a standalone Core is a workspace member, not its own unused dependency', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bifang-rust-core-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  initialize({ root, identity: { projectId: 'demo', targetPlatforms: [] } });
  const manifest = fs.readFileSync(path.join(root, 'Cargo.toml'), 'utf8');
  assert.match(manifest, /^members = \["demo_core"\]$/mu);
  assert.doesNotMatch(manifest, /^demo_core\s*=/mu);
});

test('members may only inherit workspace-registered crates', () => {
  const allowed = [
    '[dependencies]', 'serde.workspace = true', 'tokio = { workspace = true, features = ["fs"], optional = true }',
    '[target.\'cfg(unix)\'.dependencies]', 'libc . workspace = true # 平台依赖',
    '[build-dependencies]', 'prost-build.workspace = true', '[lib]', 'path = "src/lib.rs"',
  ].join('\n');
  assert.deepEqual(dependencyViolations([{ file: 'ok/Cargo.toml', text: allowed }]), []);
  const denied = [
    '[dependencies]', 'serde = "1"', 'local = { path = "../local" }', 'remote = { workspace = true, git = "https://x" }',
    '[dev-dependencies]', 'tokio = { version = "1", features = ["rt"] }', '[dependencies.extra]', 'version = "1"',
  ].join('\n');
  assert.deepEqual(dependencyViolations([{ file: 'bad/Cargo.toml', text: denied }]), [
    'bad/Cargo.toml [dependencies] serde', 'bad/Cargo.toml [dependencies] local', 'bad/Cargo.toml [dependencies] remote',
    'bad/Cargo.toml [dev-dependencies] tokio', 'bad/Cargo.toml [dependencies.extra]',
  ]);
});

test('a project inside the Workspace root Cargo workspace reads its own facts and members', t => {
  if (spawnSync('cargo', ['--version']).status !== 0) return t.skip('cargo unavailable');
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bifang-rust-unified-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (relative, content) => {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  };
  write('Cargo.toml', [
    '[workspace]', 'members = ["demo/demo_core", "other/other_core", "shared/runtime", "shared/protocol"]', 'resolver = "3"', '',
    '[workspace.package]', 'edition = "2024"', '',
    '[workspace.dependencies]', 'demo_core = { path = "demo/demo_core" }',
    'runtime = { path = "shared/runtime" }', 'protocol = { path = "shared/protocol" }', '',
    '[workspace.metadata.bifang-harness.projects.demo]', 'project-id = "demo"', 'target-platforms = ["macos"]', 'interfaces = []', '',
  ].join('\n'));
  for (const id of ['demo', 'other']) {
    write(id + '/' + id + '_core/Cargo.toml', '[package]\nname = "' + id + '_core"\nversion = "0.2.0"\nedition.workspace = true\n');
    write(id + '/' + id + '_core/src/lib.rs', '');
  }
  // Both products consume the protocol. Only demo and its external runtime ship together.
  for (const name of ['runtime', 'protocol']) {
    write('shared/' + name + '/Cargo.toml', '[package]\nname = "' + name + '"\nversion = "0.2.0"\nedition.workspace = true\n');
    write('shared/' + name + '/src/lib.rs', '');
  }
  const depend = (dir, dependency) => fs.appendFileSync(path.join(root, dir, 'Cargo.toml'),
    '\n[dependencies]\n' + dependency + '.workspace = true\n');
  depend('demo/demo_core', 'runtime');
  depend('shared/runtime', 'protocol');
  const sibling = path.join(root, 'other/other_core/Cargo.toml');
  fs.renameSync(sibling, sibling + '.missing');
  assert.throws(() => workspace(path.join(root, 'demo')), /other_core/u);
  fs.renameSync(sibling + '.missing', sibling);
  depend('other/other_core', 'protocol');
  const project = workspace(path.join(root, 'demo'));
  assert.equal(project.unified, true);
  assert.equal(project.workspaceRoot, root);
  assert.equal(project.core.name, 'demo_core');
  assert.deepEqual(project.members.map(pkg => pkg.name), ['demo_core']);
  assert.deepEqual(project.facts['target-platforms'], ['macos']);
  assert.throws(() => workspace(path.join(root, 'other')), /缺少匹配的 Cargo 共享 core/u);

  const run = (command, args) => {
    const result = spawnSync(command, args, { cwd: root, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  run('git', ['init', '--quiet']);
  run('cargo', ['generate-lockfile', '--offline']);
  const edits = new Map();
  const edit = (relative, transform) =>
    edits.set(relative.split(path.sep).join('/'), transform(edits.get(relative) ?? fs.readFileSync(path.join(root, relative), 'utf8')));
  const versionRequest = {
    root: path.join(root, 'demo'), currentVersion: '0.2.0', expectedVersion: '0.3.0',
    editText: (relative, transform) => edit('demo/' + relative, transform),
    editWorkspaceCargoLock: transform => edit('Cargo.lock', transform),
  };
  renderVersion(versionRequest);
  assert.deepEqual([...edits.keys()], ['demo/demo_core/Cargo.toml']);
  edits.clear(); // A new preview starts from the tracked workspace.
  run('git', ['add', 'Cargo.lock']);
  renderVersion(versionRequest);
  assert.deepEqual([...edits.keys()], ['demo/demo_core/Cargo.toml', 'Cargo.lock']);
  // A project hook must extend the proposed root lock, without discarding the host edit.
  edit('shared/runtime/Cargo.toml', source => source.replace('0.2.0', '0.3.0'));
  versionRequest.editWorkspaceCargoLock(source => updateWorkspaceLock(source, new Set(['runtime']), '0.2.0', '0.3.0'));
  for (const [relative, content] of edits) write(relative, content);
  const metadata = JSON.parse(run('cargo', ['metadata', '--offline', '--locked', '--format-version', '1']));
  assert.deepEqual(Object.fromEntries(metadata.packages.map(pkg => [pkg.name, pkg.version])), {
    demo_core: '0.3.0', runtime: '0.3.0', protocol: '0.2.0', other_core: '0.2.0',
  });

  const names = new Map(metadata.packages.map(pkg => [pkg.id, pkg.name]));
  const edges = metadata.resolve.nodes.flatMap(node => node.dependencies.map(dep => names.get(node.id) + ' -> ' + names.get(dep)));
  assert.deepEqual(edges.sort(), ['demo_core -> runtime', 'other_core -> protocol', 'runtime -> protocol']);
  fs.appendFileSync(path.join(root, 'demo/demo_core/Cargo.toml'), '\nserde = "1"\n');
  assert.throws(() => workspace(path.join(root, 'demo')), /demo_core\/Cargo\.toml \[dependencies\] serde/u);
});

test('installed dependency policy checks proposed manifests before they are written', async () => {
  const { assertWorkspaceDependencies } = await import('../.agents/skills/bifang-rust-core/scripts/workspace-dependencies.mjs');
  const file = 'app/Cargo.toml';
  assert.doesNotThrow(() => assertWorkspaceDependencies([{ file, text: '[dependencies]\nlocal.workspace = true' }]));
  assert.throws(() => assertWorkspaceDependencies([{ file, text: '[dependencies]\nlocal = { path = "ext/local" }' }]),
    /app\/Cargo\.toml \[dependencies\] local/u);
});

test('workspace dependency usage includes aliases, conditional builds and consumers outside a project view', () => {
  const sibling = path.resolve('sibling');
  const lib = path.resolve('lib');
  const tables = ['dependencies', 'dev-dependencies', "target.'cfg(windows)'.build-dependencies", 'lib']
    .map((header, i) => ({ header, entries: [{ key: 'key' + i }] }));
  assert.deepEqual([...workspaceDependencyKeys(tables)], ['key0', 'key1', 'key2']);
  const usage = workspaceDependencyUsage({ workspace_members: [], packages: [{
    manifest_path: path.join(sibling, 'Cargo.toml'),
    dependencies: [{ name: 'library', rename: 'alias', optional: true, path: lib },
      { name: 'generator', kind: 'build', target: 'cfg(windows)' }, { name: 'fixture', kind: 'dev' }],
  }] });
  assert.deepEqual([...usage.keys], ['alias', 'generator', 'fixture']);
  assert.deepEqual([...usage.directories], [sibling, lib]);
});

test('only inherited declarations need workspace keys, independent membership is not a Rust import', () => {
  const tables = [
    { header: 'dependencies', entries: [
      { key: 'module', value: { path: 'ext/module' } },
      { key: 'library', path: ['library','workspace'], value: true },
    ] },
    { header: "target.'cfg(unix)'.dev-dependencies", entries: [
      { key: 'fixture', value: { workspace: true, optional: true } },
    ] },
  ];
  assert.deepEqual([...workspaceDependencyKeys(tables, { inheritedOnly: true })], ['library','fixture']);
  const usage = workspaceDependencyUsage({ packages: [
    { name: 'module', manifest_path: path.resolve('ext/module/Cargo.toml'), dependencies: [] },
  ] });
  assert(usage.directories.has(path.resolve('ext/module')));
  assert.equal(usage.keys.size, 0);
});

test('single-crate flat projects inside or outside a unified workspace resolve and bump versions without _core', t => {
  if (spawnSync('cargo', ['--version']).status !== 0) return t.skip('cargo unavailable');
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bifang-rust-flat-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (relative, content) => {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  };
  write('Cargo.toml', [
    '[workspace]', 'members = ["demo_cli"]', 'resolver = "3"', '',
    '[workspace.package]', 'edition = "2024"', '',
    '[workspace.metadata.bifang-harness.projects.demo_cli]', 'project-id = "demo_cli"', 'target-platforms = ["macos"]', 'interfaces = ["cli"]', '',
  ].join('\n'));
  write('demo_cli/Cargo.toml', '[package]\nname = "demo_cli"\nversion = "0.2.0"\nedition.workspace = true\n');
  write('demo_cli/src/main.rs', 'fn main() {}\n');
  const project = workspace(path.join(root, 'demo_cli'));
  assert.equal(project.core, null);
  assert.deepEqual(project.interfaces.map(pkg => pkg.name), ['demo_cli']);
  const init = spawnSync('git', ['init', '--quiet'], { cwd: root, encoding: 'utf8' });
  assert.equal(init.status, 0, init.stderr);
  const edits = new Map();
  renderVersion({
    root: path.join(root, 'demo_cli'), currentVersion: '0.2.0', expectedVersion: '0.3.0',
    editText: (relative, transform) => edits.set(relative, transform(fs.readFileSync(path.join(root, 'demo_cli', relative), 'utf8'))),
    editWorkspaceCargoLock: () => {},
  });
  assert.deepEqual([...edits.keys()], ['Cargo.toml']);
  assert.match(edits.get('Cargo.toml'), /version = "0\.3\.0"/u);
});
