---
name: bifang-rust-core
description: 建立或维护 Tauri、NSH 等毕方应用的 Cargo workspace 与共享 Rust Core。处理 crate 划分、业务用例、宿主边界、Rust 工具链和定向测试。
---

# Cargo 工作区与共享核心

Harness 入口 `load --select rust.core`。

- 各能力文档中的“根 `Cargo.toml`”指项目所属 Cargo 工作区的根清单：独立项目为项目根，Monorepo Workspace 成员为 Workspace 根。已有项目先从该清单和真实调用路径确认 Core 成员、版本、工具链和用例，复用现有 API、依赖与锁策略。
- 新建项目由所选宿主调用共用初始化工具生成 [中性工作区](https://github.com/BFTools3666/bifang-skills-for-rust/tree/main/.agents/skills/bifang-rust-core/assets/core-workspace)，写入已确认的项目 ID 和实际目标。根清单声明 Rust 1.100.0，成员继承 `rust-version`。`interfaces` 由宿主接线登记，中性核心只提供异步 `scaffold_status()`。Workspace 成员创建或接入时，Harness 调用本能力的 [Core 迁移工具](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-core/scripts/framework-core.mjs)，把未改动的中性 Core 移入根 `framework/<项目 ID>_domain`，原路径保留转发 API 的门面 crate，共享库登记在工作区依赖表，门面以 `.workspace = true` 引用。
- Monorepo Workspace 只有一个 Cargo 工作区，位于 Workspace 根 `Cargo.toml`。Workspace 初始化时由 Harness 生成；追加 Rust 子项目时，宿主生成的项目工作区并入根清单：成员 crate 登记到根 `members`，第三方 crate 和 `framework/` 库在根 `[workspace.dependencies]` 各登记一次，`edition`、`rust-version` 来自根 `[workspace.package]`，项目事实放在 `[workspace.metadata.bifang-harness.projects.<目录>]`。产品 crate 在自己的 `[package]` 写版本，由版本工具一同改写。同名 crate 的登记不一致时，先统一根清单，再追加。
- 成员清单只写 `<crate>.workspace = true`，可附加 `features` 或 `optional`，不得在成员内声明 `version`、`path`、`git`、`registry` 等来源。需要新 crate 时，先登记到所属工作区的 `[workspace.dependencies]`；Workspace 成员登记在根清单，独立项目登记在自己的根清单。[工作区工具](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-core/scripts/workspace.mjs) 的 `workspace()` 在适配器检查时拒绝违规成员。
- 业务校验、默认值、状态转换、幂等性和领域错误由 Core 用例负责。宿主解析协议与交互，调用用例并映射结果。具体文件、进程和网络驱动拥有实际资源与生命周期。一般 Rust 写法沿用计划中的 `rust.best-practices`。
- 新增、替换或提高直接依赖下界时，查阅 `rust.dependency-review`。使用设备已配置的共享 Cargo 产物目录；需要定位输出时用 [Cargo 工具](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-core/scripts/cargo_device_config.mjs) 读取实际 metadata 和目标目录。
- 先验证 Core 成功及最高风险失败路径，再验证受影响适配器到用例的映射。可执行 `cargo test -p <crate> --lib <用例> -- --exact`，从输出确认命中了用例。沿用项目格式与 lint 入口。

交回实际用例、稳定输入输出与错误、接入的适配器和测试证据。
