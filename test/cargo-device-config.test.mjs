import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { prepareCargoBuild } from '../.agents/skills/bifang-rust-core/scripts/cargo_device_config.mjs';

const cargoAvailable = spawnSync('cargo', ['--version']).status === 0;
const helper = fileURLToPath(new URL('../.agents/skills/bifang-rust-core/scripts/cargo_device_config.mjs', import.meta.url));

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bifang-cargo-config-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const projectRoot = path.join(root, 'project');
  const workDir = path.join(projectRoot, 'member');
  const manifest = path.join(workDir, 'Cargo.toml');
  const target = path.join(root, 'shared');
  const hostEnvironment = { CARGO_HOME: path.join(root, 'global') };
  fs.mkdirSync(path.join(workDir, 'src'), { recursive: true });
  fs.writeFileSync(manifest, '[package]\nname = "cargo-gate-fixture"\nversion = "0.1.0"\nedition = "2021"\n');
  fs.writeFileSync(path.join(workDir, 'src/lib.rs'), '');

  // A real probe can pick up ancestor .cargo files even with an isolated CARGO_HOME.
  // Script Cargo's replies for the policy cases and keep the real CLI probe separate.
  function probes(...replies) {
    const calls = [];
    const toolchainCargo = path.join(root, 'toolchain-cargo');
    function run(command, args, { cwd, env }) {
      if (command === 'rustup') return { status: 0, stdout: toolchainCargo };
      const reply = replies[calls.length];
      assert.ok(reply, 'unexpected Cargo metadata probe');
      assert.ok(args.includes('--offline') && args.includes('--no-deps') && args.includes('--locked'));
      assert.equal(args[args.indexOf('--manifest-path') + 1], manifest);
      calls.push({ command, args, cwd, env });
      return { status: 0, stdout: JSON.stringify({ workspace_root: workDir, ...reply }) };
    }
    return { calls, run, toolchainCargo };
  }
  return { root, projectRoot, workDir, target, hostEnvironment, probes,
    options: { projectRoot, hostEnvironment, buildDirectory: workDir, locked: true, environment: {} } };
}

const metadata = (target_directory, build_directory) => ({ target_directory, build_directory });

test('an isolated build inherits the device Cargo, rustup, and sccache environment', t => {
  const { root, target, workDir, hostEnvironment, options, probes } = fixture(t);
  const home = path.join(root, 'isolated');
  hostEnvironment.RUSTFLAGS = '-C debuginfo=1';
  hostEnvironment.SCCACHE_DIR = path.join(root, 'host-sccache');
  const environment = { HOME: home, USERPROFILE: home, CARGO_HOME: path.join(home, '.cargo'),
    RUSTUP_HOME: path.join(home, '.rustup'), RUSTFLAGS: '', SCCACHE_DIR: path.join(home, 'sccache'),
    CARGO_BUILD_TARGET: 'isolated-default', BIFANG_STAGE: 'release' };
  const { run, calls, toolchainCargo } = probes(metadata(target), metadata(target));
  const prepared = prepareCargoBuild({ ...options, environment, run });
  assert.deepEqual(calls.map(({ command, cwd }) => [command, cwd]), [
    [toolchainCargo, path.parse(workDir).root], ['cargo', workDir],
  ]);
  assert.equal(prepared.targetDirectory, target);
  assert.equal(prepared.environment.CARGO_HOME, hostEnvironment.CARGO_HOME);
  assert.equal(prepared.environment.RUSTUP_HOME, path.join(os.userInfo().homedir, '.rustup'));
  assert.equal(prepared.environment.RUSTFLAGS, hostEnvironment.RUSTFLAGS);
  assert.equal(prepared.environment.SCCACHE_DIR, hostEnvironment.SCCACHE_DIR);
  assert.equal(prepared.environment.CARGO_BUILD_TARGET, undefined);
  assert.equal(prepared.environment.BIFANG_STAGE, 'release');
  assert.equal(prepared.environment.HOME, home);
  assert.ok(calls.every(({ env }) => env.CARGO_HOME === hostEnvironment.CARGO_HOME));
  assert.equal(fs.existsSync(target), false);
});

test('an already displaced home does not establish Cargo and rustup defaults for the device', t => {
  const { root, target, options, probes } = fixture(t);
  const account = os.userInfo().homedir;
  const baseline = { HOME: account, USERPROFILE: account };
  const home = path.join(root, 'isolated');
  const isolated = { HOME: home, USERPROFILE: home, CARGO_HOME: path.join(home, '.cargo'),
    RUSTUP_HOME: path.join(home, '.rustup') };
  for (const host of [baseline, isolated]) {
    const { run, calls } = probes(metadata(target), metadata(target));
    const result = prepareCargoBuild({ ...options, environment: host, hostEnvironment: host, run });
    assert.equal(result.targetDirectory, target);
    assert.ok(calls.every(({ env }) => env.CARGO_HOME === path.join(account, '.cargo') &&
      env.RUSTUP_HOME === path.join(account, '.rustup')));
  }
});

test('the CLI rejects a separate directory for direct Cargo before probing the device', t => {
  const { projectRoot, workDir } = fixture(t);
  const args = [helper, '--project-root', projectRoot, '--cwd', workDir, '--command-cwd', '.'];
  const wrongCwd = spawnSync(process.execPath, [...args, '--', 'cargo', 'test'], { encoding: 'utf8' });
  assert.notEqual(wrongCwd.status, 0);
  assert.match(wrongCwd.stderr, /must run in the directory checked/u);
});

test('the CLI applies the real device environment from a separate command directory', {
  skip: !cargoAvailable && 'cargo unavailable',
}, t => {
  const { projectRoot, workDir } = fixture(t);
  let actual;
  try { actual = prepareCargoBuild({ projectRoot, buildDirectory: workDir }); }
  catch (error) {
    if (/requires a configured device-global target directory/u.test(error.message)) return t.skip(error.message);
    throw error;
  }
  const args = [helper, '--project-root', projectRoot, '--cwd', workDir, '--command-cwd', '.'];
  const child = spawnSync(process.execPath, [...args, '--', process.execPath, '-p',
    'JSON.stringify([process.cwd(), process.env.CARGO_HOME])'], { encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), [projectRoot, actual.environment.CARGO_HOME]);
});

test('the gate requires an absolute configured device target outside the project', t => {
  const { root, workDir, options, probes } = fixture(t);
  const deviceDefault = metadata(path.join(workDir, 'target'));
  for (const target of [undefined, 'relative-target', path.join(workDir, 'inside-project')]) {
    const { run } = probes(deviceDefault, metadata(target));
    const hostEnvironment = target === undefined ? {} : { CARGO_TARGET_DIR: target };
    assert.throws(() => prepareCargoBuild({ ...options, hostEnvironment, run }), /configured device-global/u);
  }

  const shared = path.join(root, 'host-env-shared');
  const hostEnvironment = { CARGO_TARGET_DIR: shared };
  const { run, calls } = probes(deviceDefault, metadata(shared), metadata(shared));
  assert.equal(prepareCargoBuild({ ...options, hostEnvironment, run }).targetDirectory, shared);
  assert.deepEqual(calls.map(({ cwd, env }) => [cwd, env.CARGO_TARGET_DIR]), [
    [path.parse(workDir).root, undefined], [path.parse(workDir).root, shared], [workDir, shared],
  ]);
});

test('the gate compares effective Cargo target and build directories with device metadata', t => {
  const { root, target, options, probes } = fixture(t);
  const alternate = path.join(root, 'task-specific');
  const base = metadata(target);
  assert.throws(() => prepareCargoBuild({ ...options, run: probes(base, metadata(alternate)).run }), /target_directory differs/u);
  for (const key of ['CARGO_TARGET_DIR', 'CARGO_BUILD_TARGET_DIR']) {
    const { run, calls } = probes(base, metadata(alternate));
    assert.throws(() => prepareCargoBuild({ ...options, environment: { [key]: alternate }, run }), /target_directory differs/u);
    assert.deepEqual(calls.map(({ env }) => env[key]), [undefined, alternate]);
  }
  const inherited = probes(base, base);
  assert.equal(prepareCargoBuild({ ...options, environment: { CARGO_TARGET_DIR: target }, run: inherited.run }).targetDirectory, target);

  const build = path.join(root, 'separate-build');
  const configured = metadata(target, build);
  assert.equal(prepareCargoBuild({ ...options, run: probes(configured, configured).run }).targetDirectory, target);
  assert.throws(() => prepareCargoBuild({ ...options, environment: { CARGO_BUILD_BUILD_DIR: alternate },
    run: probes(configured, metadata(target, alternate)).run }), /build_directory differs/u);
});

test('the gate checks direct Cargo arguments and the effective invocation', t => {
  const { root, projectRoot, target, options, probes } = fixture(t);
  const base = metadata(target);
  const cargo = { ...options, buildDirectory: projectRoot };
  const args = ['test', '--manifest-path=member/Cargo.toml'];
  const configured = probes(base, base);
  assert.equal(prepareCargoBuild({ ...cargo, args: [...args, '--config', 'build.jobs=2'], run: configured.run }).targetDirectory, target);
  assert.equal(configured.calls[1].cwd, projectRoot);
  assert.deepEqual(configured.calls[1].args.slice(0, 2), ['--config', 'build.jobs=2']);
  assert.equal(prepareCargoBuild({ ...cargo, args: [...args, '--', '--target-dir'], run: probes(base, base).run }).targetDirectory, target);
  assert.throws(() => prepareCargoBuild({ ...cargo, args: [...args, '--target-dir=target'], run: probes().run }), /--target-dir is forbidden/u);
  const alternate = path.join(root, 'task-target');
  assert.throws(() => prepareCargoBuild({ ...cargo, args: [...args, '--config=build.target-dir=' + JSON.stringify(alternate)],
    run: probes(base, metadata(alternate)).run }), /target_directory differs/u);
});

test('a repository target symlink does not stand in for configured global Cargo output', t => {
  const { workDir, target, options, probes } = fixture(t);
  const alias = path.join(workDir, 'target');
  fs.mkdirSync(target);
  try { fs.symlinkSync(target, alias, process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) return t.skip('directory link unavailable: ' + error.code);
    throw error;
  }
  assert.throws(() => prepareCargoBuild({ ...options, run: probes(metadata(alias)).run }), /configured device-global/u);
});
