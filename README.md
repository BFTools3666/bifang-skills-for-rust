# bifang-skills-for-rust

毕方 Harness 的共用 Rust 标准。Tauri 和 NSH 通过能力前置关系加载本包，使用同一份 Core 工程基座、依赖准入、文件与进程合同和 Core 边界检查器。各端拥有各自的运行时选型、依赖候选、宿主权限、适配器和打包路线。

| 能力 | 入口 |
| --- | --- |
| `rust.core` | [Cargo 工作区与共享核心](.agents/skills/bifang-rust-core/SKILL.md) |
| `rust.dependency-review` | [Cargo 依赖与锁策略](.agents/skills/bifang-rust-dependency-review/SKILL.md) |
| `rust.file-operations` | [文件读写与数据保留](.agents/skills/bifang-rust-file-operations/SKILL.md) |
| `rust.external-process` | [外部进程生命周期](.agents/skills/bifang-rust-external-process/SKILL.md) |
| `rust.core-review` | [Core 与适配器边界审查](.agents/skills/bifang-rust-core-review/SKILL.md) |

把本目录与 [bifang-harness](https://github.com/BFTools3666/bifang-harness) 和使用它的端能力包放在同一个父目录，或由 `--packs-dir` 指向该父目录。选择对应端时，Harness 会自动加载其前置的 Rust 标准。单独查阅可在 Harness 目录执行 `node scripts/harness.mjs load --select rust.core`。

中性 Core 模板和工具提取自 Tauri 与 NSH 能力包。随附原有中英文许可。
