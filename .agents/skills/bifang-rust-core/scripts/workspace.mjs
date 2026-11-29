import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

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

export function workspace(root) {
  const result = spawnSync('cargo', ['metadata', '--offline', '--no-deps', '--format-version', '1'], {
    cwd: root, encoding: 'utf8', timeout: 30_000, maxBuffer: 16 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error('Cargo 工作区检查失败：' + (result.error?.message ?? result.stderr));
  const data = JSON.parse(result.stdout);
  if (path.resolve(data.workspace_root) !== root) throw new Error('Cargo 根与项目根不一致');
  const facts = data.metadata?.['agent-first-harness'];
  const members = data.packages.filter(pkg => data.workspace_members.includes(pkg.id));
  const core = members.find(pkg => pkg.name === facts?.['project-id'] + '_core');
  if (!core || !Array.isArray(facts.interfaces) || !Array.isArray(facts['target-platforms'])) {
    throw new Error('项目缺少匹配的 Cargo 共享 core 或接口元数据');
  }
  return { data, facts, members, core };
}

export function version({ root }) {
  const { facts, core, members } = workspace(root);
  for (const selected of facts.interfaces) {
    const member = members.find(pkg => pkg.name === facts['project-id'] + '_' + selected);
    if (member?.version !== core.version) throw new Error('接口成员的 Cargo 版本与核心不一致：' + selected);
  }
  const mirrors = facts['version-mirrors'] ?? [];
  if (!Array.isArray(mirrors)) throw new Error('version-mirrors 应为项目相对路径数组');
  for (const relative of mirrors) {
    if (typeof relative !== 'string') throw new Error('version-mirrors 包含非字符串路径');
    const file = path.resolve(root, relative);
    if (!file.startsWith(root + path.sep) || fs.realpathSync(file) !== file ||
        !fs.lstatSync(file).isFile()) throw new Error('无效的版本镜像路径：' + relative);
    const actual = JSON.parse(fs.readFileSync(file, 'utf8')).version;
    if (actual !== core.version) throw new Error('版本镜像与 Cargo 不一致：' + relative);
  }
  return core.version;
}
