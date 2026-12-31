import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertWorkspaceDependencies } from './workspace-dependencies.mjs';
export { dependencyViolations } from './workspace-dependencies.mjs';

const seed = fileURLToPath(new URL('../assets/core-workspace/', import.meta.url));

export function initialize({ root, identity }) {
  const { projectId, targetPlatforms } = identity;
  const member = projectId + '_core';
  fs.mkdirSync(path.join(root, member, 'src'), { recursive: true });
  for (const [source, target] of [
    ['.gitignore', '.gitignore'], ['Cargo.toml', 'Cargo.toml'],
    ['example_tool_core/Cargo.toml', member + '/Cargo.toml'],
    ['example_tool_core/src/lib.rs', member + '/src/lib.rs'],
  ]) {
    const content = fs.readFileSync(path.join(seed, source), 'utf8').replaceAll('example_tool', projectId)
      .replace('target-platforms = []', 'target-platforms = ' + JSON.stringify(targetPlatforms));
    fs.writeFileSync(path.join(root, target), content, { flag: 'wx' });
  }
  return { member, version: '0.1.0' };
}

function cargoMetadata(root) {
  const result = spawnSync('cargo', ['metadata', '--offline', '--no-deps', '--format-version', '1'], {
    cwd: root, encoding: 'utf8', timeout: 30_000, maxBuffer: 16 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error('Cargo 工作区检查失败：' + (result.error?.message ?? result.stderr));
  return JSON.parse(result.stdout);
}

function interfaceMemberNames(projectId, iface) {
  const suffixed = projectId + '_' + iface;
  return projectId.endsWith('_' + iface) ? [suffixed, projectId] : [suffixed];
}

function resolveProductMembers(facts, members) {
  const projectId = facts['project-id'];
  const core = members.find(pkg => pkg.name === projectId + '_core') ?? null;
  const interfaces = facts.interfaces.flatMap(iface => {
    const names = interfaceMemberNames(projectId, iface);
    const matched = members.find(pkg => names.includes(pkg.name));
    return matched ? [matched] : [];
  });
  return { core, interfaces };
}

/**
 * 项目可以是独立 Cargo 工作区，也可以是 Monorepo Workspace 根工作区的直接子目录。
 * 后者的项目事实位于根清单 [workspace.metadata.bifang-harness.projects.<目录>]，成员只取本项目目录内的 crate。
 */
export function workspace(root) {
  const data = cargoMetadata(root);
  const workspaceRoot = path.resolve(data.workspace_root);
  const directory = path.relative(workspaceRoot, root);
  const unified = workspaceRoot !== root;
  if (unified && (!directory || directory.startsWith('..') || path.isAbsolute(directory) || directory.includes(path.sep))) {
    throw new Error('Cargo 根与项目根不一致');
  }
  const facts = unified ? data.metadata?.['bifang-harness']?.projects?.[directory] : data.metadata?.['bifang-harness'];
  const inside = pkg => !unified || path.resolve(pkg.manifest_path).startsWith(root + path.sep);
  const members = data.packages.filter(pkg => data.workspace_members.includes(pkg.id) && inside(pkg));
  if (!facts || !Array.isArray(facts.interfaces) || !Array.isArray(facts['target-platforms'])) {
    throw new Error('项目缺少匹配的 Cargo 共享 core 或接口元数据');
  }
  const { core, interfaces } = resolveProductMembers(facts, members);
  if (!core && !interfaces.length) {
    throw new Error('项目缺少匹配的 Cargo 共享 core 或接口元数据');
  }
  assertWorkspaceDependencies(members.map(pkg => ({
    file: path.relative(root, pkg.manifest_path).split(path.sep).join('/'), text: fs.readFileSync(pkg.manifest_path, 'utf8'),
  })));
  return { data, facts, members, core, interfaces, workspaceRoot, unified };
}

export function version({ root }) {
  const { facts, core, interfaces } = workspace(root);
  const expected = core ? core.version : interfaces[0]?.version;
  if (!expected) throw new Error('无法定位产品 Cargo 版本');
  if (core) {
    for (const selected of facts.interfaces) {
      const names = interfaceMemberNames(facts['project-id'], selected);
      const member = interfaces.find(pkg => names.includes(pkg.name));
      if (member?.version !== expected) throw new Error('接口成员的 Cargo 版本与核心不一致：' + selected);
    }
  } else {
    for (const member of interfaces) {
      if (member.version !== expected) throw new Error('接口成员的 Cargo 版本不一致：' + member.name);
    }
  }
  const mirrors = facts['version-mirrors'] ?? [];
  if (!Array.isArray(mirrors)) throw new Error('version-mirrors 应为项目相对路径数组');
  for (const relative of mirrors) {
    if (typeof relative !== 'string') throw new Error('version-mirrors 包含非字符串路径');
    const file = path.resolve(root, relative);
    if (!file.startsWith(root + path.sep) || fs.realpathSync(file) !== file ||
        !fs.lstatSync(file).isFile()) throw new Error('无效的版本镜像路径：' + relative);
    const actual = JSON.parse(fs.readFileSync(file, 'utf8')).version;
    if (actual !== expected) throw new Error('版本镜像与 Cargo 不一致：' + relative);
  }
  return expected;
}

const packageTable = /^\[package\][ \t]*(?:#[^\r\n]*)?\r?\n[\s\S]*?(?=^\[|(?![\s\S]))/mu;
const workspaceVersionTable = /^\[workspace\.package\][ \t]*(?:#[^\r\n]*)?\r?\n[\s\S]*?(?=^\[|(?![\s\S]))/mu;
const inheritsVersion = /^[ \t]*version(?:\s*\.\s*workspace\s*=\s*true|\s*=\s*\{\s*workspace\s*=\s*true\s*\})[ \t]*(?:#[^\r\n]*)?\r?$/mu;
const versionField = /^([ \t]*version[ \t]*=[ \t]*)(["'])([^"'\r\n]+)\2/mu;

function replaceVersion(table, previous, next) {
  if (versionField.exec(table)?.[3] !== previous) throw new Error('无法定位 Cargo 版本 ' + previous);
  return table.replace(versionField, (_, prefix, quote) => prefix + quote + next + quote);
}

// Cargo.lock can contain a registry crate with the same name and version as a local package.
export function updateWorkspaceLock(source, names, previous, next) {
  return source.split(/(?=^\[\[package\]\])/mu).map(block => {
    const name = /^name = "([^"]+)"\r?$/mu.exec(block)?.[1];
    if (names.has(name) && !/^source = /mu.test(block)) block = replaceVersion(block, previous, next);
    return block.replace(/^([ \t]+)"([^"\s]+) ([\d.]+)"(,?[ \t]*\r?)$/gmu,
      (line, prefix, dependency, version, suffix) => names.has(dependency) && version === previous
        ? prefix + '"' + dependency + ' ' + next + '"' + suffix : line);
  }).join('');
}

export function renderVersion({ root, currentVersion, expectedVersion, editText, editJsonVersion, editWorkspaceCargoLock }) {
  const { facts, core, interfaces, members, unified, workspaceRoot } = workspace(root);
  const product = new Set([
    ...(core ? [core.name] : []),
    ...interfaces.map(pkg => pkg.name),
    ...facts.interfaces.flatMap(name => interfaceMemberNames(facts['project-id'], name)),
  ]);
  const names = new Set();
  let inherits = false;
  const tables = new Map();
  for (const pkg of members) {
    const table = packageTable.exec(fs.readFileSync(pkg.manifest_path, 'utf8'))?.[0];
    const inherited = table && inheritsVersion.test(table);
    if (inherited || product.has(pkg.name)) names.add(pkg.name);
    if (!product.has(pkg.name)) continue;
    if (inherited) inherits = true;
    else if (table) tables.set(path.relative(root, pkg.manifest_path), [packageTable]);
    else throw new Error('无法定位产品 crate 的版本字段：' + pkg.manifest_path);
  }
  if (inherits) tables.set('Cargo.toml', [...(tables.get('Cargo.toml') ?? []), workspaceVersionTable]);
  else for (const name of names) if (!product.has(name)) names.delete(name);
  const updateExactLocalPathDeps = source => {
    const escapedPrev = currentVersion.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    return source.split('\n').map(line => {
      const match = /^([ \t]*)([A-Za-z0-9_-]+)[ \t]*=[ \t]*\{([^\r\n]*)\}([ \t]*(?:#[^\r\n]*)?\r?)$/u.exec(line);
      if (!match || !names.has(match[2])) return line;
      const body = match[3];
      if (!/\bpath[ \t]*=[ \t]*["'][^"']+["']/u.test(body)) return line;
      const versionPattern = new RegExp('(\\bversion[ \\t]*=[ \\t]*["\'])(=?)(' + escapedPrev + ')(["\'])', 'u');
      if (!versionPattern.test(body)) return line;
      const nextBody = body.replace(versionPattern, (_, head, op, _old, quote) => head + op + expectedVersion + quote);
      return match[1] + match[2] + ' = {' + nextBody + '}' + match[4];
    }).join('\n');
  };
  const editedFiles = new Set();
  for (const [file, sections] of tables) {
    editedFiles.add(file);
    editText(file, source => {
      for (const section of sections) {
        if (!section.test(source)) throw new Error('无法定位 Cargo 版本表：' + file);
        source = source.replace(section, table => replaceVersion(table, currentVersion, expectedVersion));
      }
      return updateExactLocalPathDeps(source);
    });
  }
  const extraManifests = [
    ...(unified ? [] : ['Cargo.toml']),
    ...members.map(pkg => path.relative(root, pkg.manifest_path)),
  ].filter(file => !editedFiles.has(file) && fs.lstatSync(path.join(root, file), { throwIfNoEntry: false })?.isFile());
  for (const file of new Set(extraManifests)) {
    const before = fs.readFileSync(path.join(root, file), 'utf8');
    if (updateExactLocalPathDeps(before) !== before) {
      editText(file, updateExactLocalPathDeps);
    }
  }
  for (const relative of facts['version-mirrors'] ?? []) editJsonVersion(relative);
  const tracked = spawnSync('git', ['ls-files', '--', 'Cargo.lock'], { cwd: workspaceRoot, encoding: 'utf8' });
  if (tracked.status !== 0) throw new Error('无法读取 Cargo.lock 跟踪状态');
  if (!tracked.stdout.trim()) return;
  const update = source => updateWorkspaceLock(source, names, currentVersion, expectedVersion);
  if (unified) {
    if (typeof editWorkspaceCargoLock !== 'function') throw new Error('请升级 Harness 以同步 Workspace 根的 Cargo.lock');
    editWorkspaceCargoLock(update);
  } else editText('Cargo.lock', update);
}
