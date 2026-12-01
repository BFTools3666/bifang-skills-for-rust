/**
 * Moves the neutral Core crate generated from this pack into the Workspace
 * shared library directory and leaves a facade crate at the host path. Harness
 * supplies its guarded paths, hash and library snapshot so the preview and the
 * apply step compare the same evidence as the rest of the framework migration.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const seed = fileURLToPath(new URL('../assets/core-workspace/example_tool_core/src/lib.rs', import.meta.url));
const inherited = ['version', 'edition', 'rust-version'];

function requireHost(host, names) {
  for (const name of names) {
    if (host?.[name] === undefined) throw new Error('请更新 Harness 以迁移 Rust Core：缺少 ' + name);
  }
}

/** 仅对本包生成且未改动的中性 Core 返回迁移计划，其余情况返回 null。 */
export function planFrameworkCore({ root, projectId: id, ...host }) {
  requireHost(host, ['ordinaryPath', 'sha256', 'librarySnapshot', 'frameworkDirectory']);
  const { ordinaryPath, sha256, librarySnapshot, frameworkDirectory } = host;
  const shellName = id + '_core';
  const directory = ordinaryPath(root, shellName);
  const file = ordinaryPath(root, shellName + '/Cargo.toml');
  const rust = ordinaryPath(root, shellName + '/src/lib.rs');
  if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile() ||
      !fs.lstatSync(rust, { throwIfNoEntry: false })?.isFile()) return null;
  const app = fs.readFileSync(ordinaryPath(root, 'Cargo.toml'), 'utf8');
  const original = fs.readFileSync(file, 'utf8');
  // Use the automatic conversion only for the core asset shipped by the pack.
  if (!fs.readFileSync(rust).equals(fs.readFileSync(seed))) return null;
  const rootPackage = app.match(/^\[workspace\.package\][ \t]*\r?\n([\s\S]*?)(?=^\s*\[|(?![\s\S]))/mu)?.[1] ?? '';
  const rootDependencies = app.match(/^\[workspace\.dependencies\][ \t]*\r?\n([\s\S]*?)(?=^\s*\[|(?![\s\S]))/mu)?.[1] ?? '';
  const tokio = /^tokio\s*=\s*([^\r\n]+)$/mu.exec(rootDependencies)?.[1];
  const fixed = new Map(inherited.map(key => [key, new RegExp('^' + key + '\\s*=\\s*("[^"]+")', 'mu').exec(rootPackage)?.[1]]));
  if (!tokio || [...fixed.values()].some(value => !value) ||
      [...original.matchAll(/^([\w-]+)\.workspace\s*=\s*true/mgu)].some(([, key]) => !fixed.has(key) && key !== 'tokio')) return null;
  const name = id + '_domain';
  const to = frameworkDirectory + '/' + name;
  const manifest = original.replaceAll('"' + shellName + '"', '"' + name + '"')
    .replace(/^(version|edition|rust-version|tokio)\.workspace\s*=\s*true$/gmu,
      (_, key) => key + ' = ' + (key === 'tokio' ? tokio : fixed.get(key)));
  // 共享库登记在工作区依赖表，门面只以 `.workspace = true` 引用，不在成员内写路径。
  const facade = original.replace(/\[dev-dependencies\][\s\S]*$/u, '[dependencies]\n') + name + '.workspace = true\n';
  const registry = /^\[workspace\.dependencies\][ \t]*\r?$/mu;
  if (!registry.test(app) || new RegExp('^' + name + '\\s*=', 'mu').test(app)) return null;
  const workspaceManifest = app.replace(registry, line => line + '\n' + name + ' = { path = "../' + to + '" }');
  const facadeSource = '//! 产品宿主使用的核心 API 入口。业务实现由 Workspace 中的库提供。\n\npub use ' + name + '::*;\n';
  return { shellName, to, name, manifest, facade, facadeSource, original, from: shellName, app, workspaceManifest,
    sourceSha256: librarySnapshot(directory).sourceSha256, manifestSha256: sha256(Buffer.from(manifest)) };
}

/** 按预览计划移动 Core 并写入门面 crate；每一步登记到 undo，供 Harness 回滚。 */
export function applyFrameworkCore({ root, workspace, core, undo, staging, ...host }) {
  requireHost(host, ['ordinaryPath', 'librarySnapshot']);
  const { ordinaryPath, librarySnapshot } = host;
  const source = ordinaryPath(root, core.from);
  const target = ordinaryPath(workspace, core.to);
  if (librarySnapshot(source).sourceSha256 !== core.sourceSha256 || fs.lstatSync(target, { throwIfNoEntry: false })) {
    throw new Error('Rust 核心源或 framework 目标在预览后发生变化');
  }
  if (staging) fs.writeFileSync(path.join(staging, 'core-Cargo.toml'), core.original, { flag: 'wx' });
  fs.renameSync(source, target);
  undo.push(() => fs.renameSync(target, source));
  const manifest = path.join(target, 'Cargo.toml');
  undo.push(() => fs.writeFileSync(manifest, core.original));
  fs.writeFileSync(manifest, core.manifest);
  fs.mkdirSync(source);
  undo.push(() => fs.rmdirSync(source));
  fs.mkdirSync(path.join(source, 'src'));
  undo.push(() => fs.rmdirSync(path.join(source, 'src')));
  for (const [file, content] of [['Cargo.toml', core.facade], ['src/lib.rs', core.facadeSource]]) {
    const entry = path.join(source, file);
    fs.writeFileSync(entry, content, { flag: 'wx' });
    undo.push(() => fs.unlinkSync(entry));
  }
  if (core.workspaceManifest !== undefined) {
    const manifestFile = ordinaryPath(root, 'Cargo.toml');
    if (fs.readFileSync(manifestFile, 'utf8') !== core.app) throw new Error('项目 Cargo.toml 在预览后发生变化');
    undo.push(() => fs.writeFileSync(manifestFile, core.app));
    fs.writeFileSync(manifestFile, core.workspaceManifest);
  }
}
