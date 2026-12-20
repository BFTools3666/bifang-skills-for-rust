import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { resolveCargoDeviceTarget, rustHostTriple } from '../.agents/skills/bifang-rust-core/scripts/cargo_device_config.mjs';

// Inspect a copy. The caller retains both original streams, including successful commands.
export function assertCargoDiagnostics(output, label) {
  const text = stripVTControlCharacters(output);
  assert.doesNotMatch(text, /__eh_frame section too large/iu, label + ' — macOS compact unwind overflow');
  const problem = text.match(/^.*(?:was not used in the crate graph|unused (?:workspace )?dependenc(?:y|ies)\b|cargo::unused_(?:workspace_)?dependencies).*$/imu);
  if (problem) assert.fail(label + ' — ' + problem[0].trim());
}

export function assertNoUnusedPatches(lock, label) {
  assert.doesNotMatch(lock, /^\s*\[\[\s*patch\s*\.\s*unused\s*\]\]/mu, label + ' contains [[patch.unused]]');
}

export function deviceTarget(root) {
  return resolveCargoDeviceTarget({ projectRoot: root, manifestPath: 'Cargo.toml' });
}

export function lockedGraph(cwd, run, expectedTarget) {
  const manifest = path.join(cwd, 'Cargo.toml');
  const lock = path.join(cwd, 'Cargo.lock');
  const read = file => fs.readFileSync(file, 'utf8');
  const before = read(lock);
  assertNoUnusedPatches(before, lock);
  assert.equal(deviceTarget(cwd), expectedTarget, manifest);
  const graph = JSON.parse(run('metadata', ['metadata', '--locked', '--format-version', '1',
    '--filter-platform', rustHostTriple(cwd)]));
  assert.equal(fs.realpathSync(graph.workspace_root), fs.realpathSync(cwd));
  assert.equal(fs.realpathSync(graph.target_directory), fs.realpathSync(expectedTarget));
  const duplicates = run('duplicates', ['tree', '--locked', '-d']);
  assert.equal(read(lock), before, lock);
  return { manifest: read(manifest), packages: graph.packages, duplicates };
}
