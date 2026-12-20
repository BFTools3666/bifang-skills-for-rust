const dependencyHeader = /^(?:target\..+\.)?(?:dev-|build-)?dependencies$/u;
const inheritedEntry = /^\s*[A-Za-z0-9_-]+\s*(?:\.\s*workspace\s*=\s*true|=\s*\{(?=[^}]*\bworkspace\s*=\s*true\b)[^}]*\})\s*(?:#.*)?$/u;
const sourceKeys = /\b(?:version|path|git|branch|tag|rev|registry|package)\s*=/u;

/**
 * 成员 crate 只能用 `<crate>.workspace = true`（可附 features/optional）引用工作区登记的 crate，
 * 不得在成员内声明版本、路径、Git 或注册表来源。返回违规描述。
 */
export function dependencyViolations(manifests) {
  const violations = [];
  for (const { file, text } of manifests) {
    let header = null;
    for (const line of text.split(/\r?\n/u)) {
      const table = /^\s*\[([^\][]+)\]\s*(?:#.*)?$/u.exec(line);
      if (table) {
        header = table[1].trim();
        if (/(?:^|\.)(?:dev-|build-)?dependencies\./u.test(header)) violations.push(file + ' [' + header + ']');
        continue;
      }
      if (!header || !dependencyHeader.test(header) || !line.trim() || line.trim().startsWith('#')) continue;
      const name = /^\s*([A-Za-z0-9_-]+)/u.exec(line)?.[1] ?? line.trim();
      const inline = /\{([^}]*)\}/u.exec(line)?.[1] ?? '';
      if (!inheritedEntry.test(line) || sourceKeys.test(inline)) violations.push(file + ' [' + header + '] ' + name);
    }
  }
  return violations;
}

/** 接入工具与只读验收使用同一份 Cargo 成员约束。 */
export function assertWorkspaceDependencies(manifests) {
  const violations = dependencyViolations(manifests);
  if (violations.length) {
    throw new Error('Cargo 成员须引用工作区登记的 crate（<crate>.workspace = true），不得自行声明版本、路径或来源：\n' +
      violations.join('\n'));
  }
}
