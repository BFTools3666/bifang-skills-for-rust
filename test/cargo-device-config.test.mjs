import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { prepareCargoBuild } from '../.agents/skills/bifang-rust-core/scripts/cargo_device_config.mjs';

const cargoAvailable = spawnSync('cargo', ['--version']).status === 0;
const testOptions = { skip: !cargoAvailable && 'cargo unavailable' };

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bifang-cargo-config-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cargoHome = path.join(root, 'global');
  const projectRoot = path.join(root, 'project');
  const workDir = path.join(projectRoot, 'member');
  const target = path.join(root, 'shared');
  for (const directory of [cargoHome, path.join(workDir, 'src'), path.join(workDir, '.cargo')]) {
    fs.mkdirSync(directory, { recursive: true });
  }
  fs.writeFileSync(path.join(workDir, 'Cargo.toml'), '[package]\nname = "cargo-gate-fixture"\nversion = "0.1.0"\nedition = "2021"\n');
  fs.writeFileSync(path.join(workDir, 'src/lib.rs'), '');
  const hostEnvironment = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^CARGO(?:_|$)/iu.test(key)));
  hostEnvironment.CARGO_HOME = cargoHome;
  const config = path.join(cargoHome, 'config.toml');
  const targetConfig = '[build]\ntarget-dir = ' + JSON.stringify(target) + '\n';
  return { root, projectRoot, workDir, target, hostEnvironment, config, targetConfig,
    options: { projectRoot, hostEnvironment, buildDirectory: workDir, locked: true } };
}

test('an isolated build inherits the device Cargo, rustup, and sccache environment', testOptions, t => {
  const { root, target, hostEnvironment, config, targetConfig, options } = fixture(t);
  fs.writeFileSync(config, targetConfig);
  const home = path.join(root, 'isolated');
  fs.mkdirSync(path.join(home, '.cargo'), { recursive: true });
  fs.writeFileSync(path.join(home, '.cargo/config.toml'), '[build]\ntarget-dir = "isolated-target"\n');
  hostEnvironment.RUSTFLAGS = '-C debuginfo=1';
  hostEnvironment.SCCACHE_DIR = path.join(root, 'host-sccache');
  const environment = { HOME: home, USERPROFILE: home, CARGO_HOME: path.join(home, '.cargo'),
    RUSTUP_HOME: path.join(home, '.rustup'), RUSTFLAGS: '', SCCACHE_DIR: path.join(home, 'sccache'),
    CARGO_BUILD_TARGET: 'isolated-default', BIFANG_STAGE: 'release' };
  const prepared = prepareCargoBuild({ ...options, environment });
  assert.equal(prepared.targetDirectory, target);
  assert.equal(prepared.environment.CARGO_HOME, hostEnvironment.CARGO_HOME);
  assert.equal(prepared.environment.RUSTUP_HOME, path.resolve(hostEnvironment.RUSTUP_HOME || path.join(os.userInfo().homedir, '.rustup')));
  assert.equal(prepared.environment.RUSTFLAGS, hostEnvironment.RUSTFLAGS);
  assert.equal(prepared.environment.SCCACHE_DIR, hostEnvironment.SCCACHE_DIR);
  assert.equal(prepared.environment.CARGO_BUILD_TARGET, undefined);
  assert.equal(prepared.environment.BIFANG_STAGE, 'release');
  assert.equal(prepared.environment.HOME, home);
  assert.equal(fs.existsSync(target), false);
});

test('an already displaced home does not establish Cargo and rustup defaults for the device', testOptions, t => {
  const { root, hostEnvironment, options } = fixture(t);
  const account = os.userInfo().homedir;
  delete hostEnvironment.CARGO_HOME;
  delete hostEnvironment.RUSTUP_HOME;
  const baseline = { ...hostEnvironment, HOME: account, USERPROFILE: account };
  const home = path.join(root, 'isolated');
  const cargoHome = path.join(home, '.cargo');
  fs.mkdirSync(cargoHome, { recursive: true });
  fs.writeFileSync(path.join(cargoHome, 'config.toml'), '[build]\ntarget-dir = "isolated-output"\n');
  const isolated = { ...baseline, HOME: home, USERPROFILE: home, CARGO_HOME: cargoHome,
    RUSTUP_HOME: path.join(home, '.rustup') };
  const getResult = host => {
    const probes = [];
    const outcome = {};
    try {
      outcome.target = prepareCargoBuild({ ...options, environment: host, hostEnvironment: host,
        run: (command, args, execution) => {
          probes.push([execution.env.CARGO_HOME, execution.env.RUSTUP_HOME]);
          return spawnSync(command, args, execution);
        } }).targetDirectory;
    } catch (error) { outcome.error = error.message; }
    assert.ok(probes.length);
    assert.ok(probes.every(([cargo, rustup]) => cargo === path.join(account, '.cargo') && rustup === path.join(account, '.rustup')));
    return outcome;
  };
  assert.deepEqual(getResult(isolated), getResult(baseline));
});

test('the CLI applies the verified environment from a separate command directory', testOptions, t => {
  const { projectRoot, workDir, hostEnvironment, config, targetConfig } = fixture(t);
  fs.writeFileSync(config, targetConfig);
  const helper = fileURLToPath(new URL('../.agents/skills/bifang-rust-core/scripts/cargo_device_config.mjs', import.meta.url));
  const settings = { env: hostEnvironment, encoding: 'utf8' };
  const args = [helper, '--project-root', projectRoot, '--cwd', workDir, '--command-cwd', '.'];
  const child = spawnSync(process.execPath, [...args, '--', process.execPath, '-p',
    'JSON.stringify([process.cwd(), process.env.CARGO_HOME])'], settings);
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), [projectRoot, hostEnvironment.CARGO_HOME]);
  const wrongCwd = spawnSync(process.execPath, [...args, '--', 'cargo', 'test'], settings);
  assert.notEqual(wrongCwd.status, 0);
  assert.match(wrongCwd.stderr, /must run in the directory checked/u);
});

test('the gate honors host config options and rejects default, project, and external overrides of the device target', testOptions, t => {
  const { root, workDir, target, hostEnvironment, config, targetConfig, options } = fixture(t);
  const arbitrary = path.join(root, 'task-specific');
  const hostEnvShared = path.join(root, 'host-env-shared');
  const separateBuild = path.join(root, 'host-separate-build');
  assert.throws(() => prepareCargoBuild({ ...options, environment: {} }), /configured device-global/u);
  hostEnvironment.CARGO_TARGET_DIR = 'relative-target';
  assert.throws(() => prepareCargoBuild({ ...options, environment: {} }), /configured device-global/u);
  hostEnvironment.CARGO_TARGET_DIR = path.join(workDir, 'inside-project');
  assert.throws(() => prepareCargoBuild({ ...options, environment: {} }), /configured device-global/u);
  // 宿主仅通过环境变量导出绝对共享路径时严格读取，且禁止子环境或项目配置私自篡改。
  hostEnvironment.CARGO_TARGET_DIR = hostEnvShared;
  assert.equal(prepareCargoBuild({ ...options, environment: {} }).targetDirectory, hostEnvShared);
  assert.throws(() => prepareCargoBuild({ ...options, environment: { CARGO_TARGET_DIR: arbitrary } }), /target_directory differs/u);
  delete hostEnvironment.CARGO_TARGET_DIR;

  fs.writeFileSync(config, targetConfig);
  fs.writeFileSync(path.join(workDir, '.cargo/config.toml'), '[build]\ntarget-dir = "local-target"\n');
  assert.throws(() => prepareCargoBuild({ ...options, environment: {} }), /target_directory differs/u);
  fs.unlinkSync(path.join(workDir, '.cargo/config.toml'));
  assert.throws(() => prepareCargoBuild({ ...options, environment: { CARGO_TARGET_DIR: arbitrary } }), /target_directory differs/u);
  assert.throws(() => prepareCargoBuild({ ...options, environment: { CARGO_BUILD_TARGET_DIR: arbitrary } }), /target_directory differs/u);
  assert.equal(prepareCargoBuild({ ...options, environment: { CARGO_TARGET_DIR: target } }).targetDirectory, target);

  // 宿主在全局配置中分别声明 target-dir 与独立 build-dir 时均予以严格遵循。
  fs.writeFileSync(config, `[build]\ntarget-dir = ${JSON.stringify(target)}\nbuild-dir = ${JSON.stringify(separateBuild)}\n`);
  assert.equal(prepareCargoBuild({ ...options, environment: {} }).targetDirectory, target);
  assert.throws(() => prepareCargoBuild({ ...options, environment: { CARGO_BUILD_BUILD_DIR: arbitrary } }), /build_directory/u);
});

test('the gate checks the direct Cargo arguments and execution directory', testOptions, t => {
  const { root, projectRoot, target, config, targetConfig, options } = fixture(t);
  fs.writeFileSync(config, targetConfig);
  const cargo = { ...options, buildDirectory: projectRoot, environment: {} };
  const args = ['test', '--manifest-path=member/Cargo.toml'];
  assert.equal(prepareCargoBuild({ ...cargo, args: [...args, '--config', 'build.jobs=2'] }).targetDirectory, target);
  assert.equal(prepareCargoBuild({ ...cargo, args: [...args, '--', '--target-dir'] }).targetDirectory, target);
  assert.throws(() => prepareCargoBuild({ ...cargo, args: [...args, '--target-dir=target'] }), /--target-dir is forbidden/u);
  assert.throws(() => prepareCargoBuild({ ...cargo, args: [...args, '--config=build.target-dir=' + JSON.stringify(path.join(root, 'task-target'))] }), /target_directory differs/u);
  assert.throws(() => prepareCargoBuild({ ...cargo, args, environment: { CARGO_BUILD_BUILD_DIR: path.join(root, 'task-build') } }), /build_directory/u);
});

test('a repository target symlink does not stand in for configured global Cargo output', {
  skip: !cargoAvailable || process.platform === 'win32',
}, t => {
  const { workDir, target, options } = fixture(t);
  fs.mkdirSync(target);
  fs.symlinkSync(target, path.join(workDir, 'target'), 'dir');
  assert.throws(() => prepareCargoBuild({ ...options, environment: {} }), /configured device-global/u);
});
