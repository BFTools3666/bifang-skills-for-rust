# bifang-skills-for-rust

本规则适用于本能力包的源码仓库。

- 日常源码变更直接在 `main` 上开发和提交。获授权后，将提交直接推送到已配置远端的 `main`。工作分支和 PR 按用户明确要求采用。
- 提交前检查差异并运行受影响的验证。推送后复读远端 `main`，核对提交 SHA。
- 改码前由 Agent 用 Harness 的 `branch sync` 同步本仓并自动安装 `pre-commit`。跨仓变更在第一次提交前分别暂存。[NSH 提交前检查](https://github.com/BFTools3666/bifang-harness/blob/main/GUIDE.md#nsh-从零验证)按三个暂存区自动选择范围。纯文档、知识索引和 Skill 说明只验证受影响的检索词、角色和关联 Skill，无法确定范围时执行完整检索与加载。文档检查自动复用已核对的源码快照和能力包缓存，检查失败仍须修复后重新提交。涉及模板、脚本或依赖时执行全量从零回归。无需用户另行运行回归。
