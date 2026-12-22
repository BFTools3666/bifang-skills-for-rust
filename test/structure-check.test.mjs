import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkDeslop } from '../.agents/skills/bifang-rust-best-practices/scripts/deslop.mjs';

const references = path.join(import.meta.dirname, '../.agents/skills/bifang-rust-best-practices/references');

test('structure check covers member workspaces, uses the baseline and reports new diagnostics', { skip: process.platform === 'win32' }, t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bifang-structure-')));
  const original = process.env.PATH;
  t.after(() => {
    process.env.PATH = original;
    fs.rmSync(root, { recursive: true, force: true });
  });
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'deslop-please'), '#!/bin/sh\necho "usage: --lang rust"\n', { mode: 0o755 });
  process.env.PATH = bin + path.delimiter + original;
  const members = ['api', 'web'].map(name => path.join(root, name));
  for (const member of members) fs.mkdirSync(member);
  fs.writeFileSync(path.join(members[0], 'Cargo.toml'), '[workspace]\n');
  const calls = [];
  const passed = (...call) => { calls.push(call); return { status: 0 }; };
  assert.deepEqual(checkDeslop(root, members, passed).map(item => item.directory), ['api']);
  assert.deepEqual(calls[0], [members[0], 'api', ['--lang', 'rust']]);
  const failed = () => ({ status: 1, stderr: 'error[module-cycle]' });
  assert.throws(() => checkDeslop(root, members, failed), /--update-allow deslop-allow\.txt[\s\S]*module-cycle/u);
  fs.writeFileSync(path.join(members[0], 'deslop-allow.txt'), '');
  assert.equal(checkDeslop(root, members, passed)[0].allow, true);
  fs.writeFileSync(path.join(root, 'Cargo.toml'), '[workspace]\n');
  assert.deepEqual(checkDeslop(root, members, passed).map(item => item.directory), ['.']);
});

test('downstream rules recognize a complete structure policy and reject a bare mention', () => {
  const rules = JSON.parse(fs.readFileSync(path.join(references, 'agent-rules.json'), 'utf8'));
  for (const { file } of rules) assert(fs.statSync(path.join(references, file)).isFile(), file);
  const [{ file, satisfiedBy }] = rules;
  const matches = text => satisfiedBy.every(source => new RegExp(source, 'iu').test(text));
  assert(matches(fs.readFileSync(path.join(references, file), 'utf8')));
  assert(!matches('Use deslop-please from https://github.com/deterministic-machines/deslop-please'));
});
