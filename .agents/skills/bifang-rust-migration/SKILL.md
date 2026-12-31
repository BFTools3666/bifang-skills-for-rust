---
name: bifang-rust-migration
description: 将明确选定的模块或热点逻辑迁移到纯 Rust。用 BeautifulRust 设计接口和移植测试，可用 Rust-anything 测量、分单元迁移并验证行为等价。
---

# 迁移到 Rust

1. 从已确认的迁移目标确定模块边界、消费者、输入输出、可观察错误和回退方式。先记录原实现的普通输入、边界、异常和真实测试结果。涉及性能目标时记录可比基线。
2. 按用例逐单元迁移，用类型、所有权和领域错误表达合同，将对照用例带到 Rust 测试。迁移后的业务实现用 Rust，验证夹具可继续运行原实现。参考 [BeautifulRust 移植指南](https://github.com/morganlinton/BeautifulRust/blob/main/skills/rust-port/SKILL.md)。
3. 可按需用 Rust-anything 做热点分析、记录行为和验证单元。先核对实际 CLI 或 MCP 版本及其命令，在需要构建的步骤前确认工具严格沿用宿主全局 Cargo 配置与共享 Cargo 目标目录（禁止私自重定向 `target-dir`）。存在版本或目录不兼容时，用项目现有构建入口完成行为对照，记录工具门禁的实际状态。桥接工具按已确认的宿主接口或验证用途使用。操作入口见 [Rust-anything Skill](https://github.com/erkamyaman/rust-anything/blob/main/skills/rust-anything/SKILL.md)。
4. 复核原始用例与 Rust 结果的行为差异、实际消费者接线和可回退的替换点。性能结论使用同环境实测。报告已通过的项目回归与工具门禁证据。

### Rust-anything 6.5.0 的构建目录

先用 `rust-anything analyze` 分析源码。执行构建前核对[上游目录选择逻辑](https://github.com/erkamyaman/rust-anything/blob/v6.5.0/src/cache.rs#L1-L9)。同名包冲突、包内路径依赖和应用入口构建可能使用项目内的 `target/`，共享构建也可能向其中复制动态库。遇到这些路径时，改用项目的 Cargo 入口，并通过 `cargo metadata --format-version 1 --no-deps` 核对 `target_directory`。保留共享缓存，单独记录尚未执行的迁移门禁。
