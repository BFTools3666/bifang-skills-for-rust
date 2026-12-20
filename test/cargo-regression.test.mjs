import assert from 'node:assert/strict';
import test from 'node:test';
import { assertCargoDiagnostics, assertNoUnusedPatches } from './cargo-regression.mjs';

test('successful Cargo commands can still report an unused patch or dependency', () => {
  for (const line of [
    'warning: patch `some-new-package v1.2.3 (path)` was not used in the crate graph.',
    'warning: patch `some-new-package`\n  was not used in the crate graph.',
    '\x1b[33mwarning\x1b[0m: Patch new-package was not used in the crate graph.',
    'warning: unused workspace dependency foo', 'warning: unused dependency bar',
    'warning: unused dependencies', 'note: cargo::unused_workspace_dependencies', 'cargo::unused_dependencies',
  ]) {
    assert.throws(() => assertCargoDiagnostics('start\n' + line + '\nFinished', 'probe'), /probe/u);
  }
  assert.doesNotThrow(() => assertCargoDiagnostics('Checking patch-tools\nFinished', 'probe'));
});

test('a successful macOS link must fit the compact unwind table', () => {
  const warning = 'warning: linker stderr: ld: __eh_frame section too large (max 16MB) to encode dwarf unwind offsets in compact unwind table';
  assert.throws(() => assertCargoDiagnostics(warning + '\nFinished', 'native'), /native.*compact unwind/u);
  assert.doesNotThrow(() => assertCargoDiagnostics('Reading __eh_frame section', 'native'));
});

test('a quiet second build cannot hide unused patch records in a generated lock', () => {
  for (const header of ['[[patch.unused]]', '  [[ patch . unused ]] # old entry']) {
    assert.throws(() => assertNoUnusedPatches('version = 4\n' + header + '\nname = "some-package"', 'runner'), /runner/u);
  }
  assertNoUnusedPatches('version = 4\n# [[patch.unused]]\n[[package]]\nname = "patch"', 'runner');
});
