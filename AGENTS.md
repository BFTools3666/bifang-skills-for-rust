# bifang-skills-for-rust

本规则适用于本能力包的源码仓库。

- 日常源码变更直接在 `main` 上开发和提交。获授权后，将提交直接推送到已配置远端的 `main`。工作分支和 PR 按用户明确要求采用。
- 提交前检查差异并运行受影响的验证。推送后复读远端 `main`，核对提交 SHA。
- 相关改动推送到 `main` 后，检查本仓库自动触发的 [NSH 从零回归](.github/workflows/nsh-regression.yml)。核对 `push` 事件、提交 SHA 和快照。复用时核对原提交的 `NSH / verified snapshot` 状态及全量任务报告。登记成功后若状态仍为 `pending`，需等自动核对完成，不能据此判定回归通过。无需手动启动。
