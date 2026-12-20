# bifang-skills-for-rust

毕方 Harness 的共用 Rust 标准。Rust Server、Tauri、NSH、CLI 和 MCP 通过能力前置关系加载本包，使用同一份 Core 工程基座、依赖准入、文件与进程合同和 Core 边界检查器。Rust 写法、代码审查和迁移接入 BeautifulRust 与 Rust-anything 的方法。各端拥有各自的运行时选型、依赖候选、宿主权限、适配器和打包路线。

| 能力 | 入口 |
| --- | --- |
| `rust.best-practices` | [Rust 写法与代码质量](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-best-practices/SKILL.md)，随 Core 加载，提供 deslop-please 结构检查与下游 AGENTS.md 规则 |
| `rust.core` | [Cargo 工作区与共享核心](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-core/SKILL.md) |
| `rust.dependency-review` | [SeaORM Entity、SeaQuery 和 Rustls 标准](.agents/skills/bifang-rust-dependency-review/references/technology-standards.md) · [Cargo 依赖与锁策略](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-dependency-review/SKILL.md) |
| `rust.file-operations` | [文件读写与数据保留](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-file-operations/SKILL.md) |
| `rust.external-process` | [外部进程生命周期](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-external-process/SKILL.md) |
| `rust.core-review` | [Core 与适配器边界审查](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-core-review/SKILL.md) |
| `rust.review` | [Rust 代码审查](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-review/SKILL.md)，按专项选择 |
| `rust.migration` | [迁移到 Rust 与行为对照](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-migration/SKILL.md)，按专项选择 |


## NSH 从零回归

本包的 Skill、清单、测试、入口文档或回归工作流推送到 `main` 后，[GitHub Actions](https://github.com/BFTools3666/bifang-skills-for-rust/actions/workflows/nsh-regression.yml) 自动调用 [Harness 的远端回归](https://github.com/BFTools3666/bifang-harness/blob/main/GUIDE.md#nsh-从零验证)。同一快照只执行一次全量回归。复用仓库登记待核对的提交后立即释放 Linux 运行器。推送任务登记成功后，查看提交上的 `NSH / verified snapshot` 状态。定时任务每次只查询一轮，核对执行仓库、快照、运行次数和报告后写回成功或失败，全部处理完后自动停用。

仅在空白 CI 托管机上，Cargo 的 `[profile.dev.package."*"]` 将普通依赖的 `opt-level` 设为 1，`debug` 设为 0，保留按包指定的设置。每次从空缓存建项并重新编译，仍检查原始警告和对照用例。完全关闭优化可能导致 macOS 可执行文件的展开信息过大，出现 `__eh_frame section too large` 将使回归失败。在运行摘要中核对推送 SHA 和快照，按链接下载执行仓库的报告与日志，检查工作区与运行器依赖图、未使用依赖诊断及共享依赖清理结果。

## 在 Harness 中使用

在 [bifang-harness](https://github.com/BFTools3666/bifang-harness) 检出目录执行。

```sh
node scripts/harness.mjs packs sync --pack rust
# 使用返回的 cache 路径作为 --cache-dir（查看全量地图时运行 packs sync）
node scripts/harness.mjs discover --pack rust --cache-dir "$pack_cache"
node scripts/harness.mjs discover --query deslop-please --pack rust --cache-dir "$pack_cache"
node scripts/harness.mjs load --select rust.core --cache-dir "$pack_cache"
node scripts/harness.mjs load --role developer --select rust.migration --cache-dir "$pack_cache"
```
