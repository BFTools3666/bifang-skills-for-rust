# bifang-skills-for-rust

本规则适用于本能力包的源码仓库。

- 日常源码变更直接在 `main` 上开发和提交。获授权后，将提交直接推送到已配置远端的 `main`。工作分支和 PR 按用户明确要求采用。
- 提交前检查差异并运行受影响的验证。推送后复读远端 `main`，核对提交 SHA。
- 需要验证 NSH 集成时，按 [NSH 从零验证](https://github.com/BFTools3666/bifang-harness/blob/main/GUIDE.md#nsh-从零验证) 在 Harness 源码仓运行本地回归。
