# bifang-skills-for-rust

本规则适用于本能力包的源码仓库。

- 日常源码变更直接在 `main` 上开发和提交。获授权后，将提交直接推送到已配置远端的 `main`。工作分支和 PR 按用户明确要求采用。
- 提交前检查差异并运行受影响的验证。推送后复读远端 `main`，核对提交 SHA。
- 改码前由 Agent 用 Harness 的 `branch sync` 同步本仓并自动安装 `pre-commit`。跨仓变更在第一次提交前分别暂存。涉及 NSH 的改动会自动执行[本地从零回归](https://github.com/BFTools3666/bifang-harness/blob/main/GUIDE.md#nsh-从零验证)，同一快照复用通过记录。无需用户另行运行回归。
