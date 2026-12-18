import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyFrameworkCore, planFrameworkCore } from '../.agents/skills/bifang-rust-core/scripts/framework-core.mjs';

const seed = fileURLToPath(new URL('../.agents/skills/bifang-rust-core/assets/core-workspace/', import.meta.url));
const sha256 = value => createHash('sha256').update(value).digest('hex');
function ordinaryPath(root, relative) {
  const file = path.resolve(root, relative);
  const inside = path.relative(root, file);
  if (inside === '..' || inside.startsWith('..' + path.sep) || path.isAbsolute(inside)) throw new Error('超出项目根目录：' + relative);
  return file;
}
// Stands in for the Harness library snapshot: a digest over every file below the crate.
function librarySnapshot(directory) {
  const files = fs.readdirSync(directory, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())
    .map(entry => path.relative(directory, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')).sort();
  return { sourceSha256: sha256(files.map(file => file + '\0' + sha256(fs.readFileSync(path.join(directory, file)))).join('\n')) };
}
const host = { ordinaryPath, sha256, librarySnapshot, frameworkDirectory: 'framework' };

function project(t) {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'bifang-framework-core-'));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  const root = path.join(workspace, 'demo_gui');
  fs.cpSync(seed, root, { recursive: true });
  fs.renameSync(path.join(root, 'example_tool_core'), path.join(root, 'demo_core'));
  for (const file of ['Cargo.toml', 'demo_core/Cargo.toml']) {
    const target = path.join(root, file);
    fs.writeFileSync(target, fs.readFileSync(target, 'utf8').replaceAll('example_tool', 'demo'));
  }
  fs.mkdirSync(path.join(workspace, 'framework'));
  return { workspace, root };
}

test('the generated Core moves to framework with pinned workspace values and a facade crate', t => {
  const { workspace, root } = project(t);
  const core = planFrameworkCore({ root, projectId: 'demo', ...host });
  assert.equal(core.from, 'demo_core');
  assert.equal(core.to, 'framework/demo_domain');
  assert.match(core.manifest, /^name = "demo_domain"$/mu);
  assert.match(core.manifest, /^rust-version = "1\.100\.0"$/mu);
  const candidates = new URL('../.agents/skills/bifang-rust-dependency-review/references/registry-candidates.json', import.meta.url);
  const { crates } = JSON.parse(fs.readFileSync(candidates, 'utf8'));
  assert.equal(/^tokio = \{ version = "([^"]+)"/mu.exec(core.manifest)?.[1], crates.tokio.version);
  assert.doesNotMatch(core.manifest, /\.workspace = true/u);
  assert.equal(core.manifestSha256, sha256(Buffer.from(core.manifest)));
  const undo = [];
  const appBefore = fs.readFileSync(path.join(root, 'Cargo.toml'), 'utf8');
  applyFrameworkCore({ root, workspace, core, undo, ...host });
  assert.equal(fs.readFileSync(path.join(workspace, 'framework/demo_domain/Cargo.toml'), 'utf8'), core.manifest);
  const facade = fs.readFileSync(path.join(root, 'demo_core/Cargo.toml'), 'utf8');
  assert.match(facade, /^demo_domain\.workspace = true$/mu);
  assert.doesNotMatch(facade, /^demo_domain\s*=/mu);
  assert.match(fs.readFileSync(path.join(root, 'Cargo.toml'), 'utf8'),
    /^\[workspace\.dependencies\]\r?\ndemo_domain = \{ path = "\.\.\/framework\/demo_domain" \}$/mu);
  assert.match(fs.readFileSync(path.join(root, 'demo_core/src/lib.rs'), 'utf8'), /pub use demo_domain::\*;/u);
  for (const step of undo.reverse()) step();
  assert.equal(fs.readFileSync(path.join(root, 'demo_core/Cargo.toml'), 'utf8'), core.original);
  assert.equal(fs.readFileSync(path.join(root, 'Cargo.toml'), 'utf8'), appBefore);
  assert.ok(!fs.existsSync(path.join(workspace, 'framework/demo_domain')));
});

test('an edited Core is left in place and a changed source after preview is refused', t => {
  const { workspace, root } = project(t);
  const core = planFrameworkCore({ root, projectId: 'demo', ...host });
  fs.appendFileSync(path.join(root, 'demo_core/src/lib.rs'), '\n// 已有业务\n');
  assert.equal(planFrameworkCore({ root, projectId: 'demo', ...host }), null);
  assert.throws(() => applyFrameworkCore({ root, workspace, core, undo: [], ...host }), /预览后发生变化/u);
  assert.equal(planFrameworkCore({ root, projectId: 'other', ...host }), null);
});

test('an outdated Harness host is asked to update', t => {
  const { root } = project(t);
  assert.throws(() => planFrameworkCore({ root, projectId: 'demo', ordinaryPath, sha256 }), /请更新 Harness/u);
});
