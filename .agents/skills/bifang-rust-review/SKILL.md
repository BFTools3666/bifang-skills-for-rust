---
name: bifang-rust-review
description: 按 BeautifulRust 审查实际 Rust diff、crate 或模块的正确性、API、资源生命周期及测试，交回有位置和证据的修正项。
---

# Rust 代码审查

涉及数据库或 TLS 时，按[共用规则](../bifang-rust-best-practices/references/agents-database-tls.md)核对实体映射、查询构造、SQLx 例外依据和实际 TLS 后端。区分业务直接使用 SQLx 和 SeaORM 的底层驱动。

从请求限定的 diff、crate 或模块开始。结合项目工具链、已声明的 lint 和实际调用核对所有权、公开 API、错误回收、异步及 `unsafe` 前置条件。规则依据见 [BeautifulRust 审查指南](https://github.com/morganlinton/BeautifulRust/blob/main/skills/rust-review/SKILL.md)。

沿受影响调用检查最容易出错的输入、取消及并发路径。依据项目入口运行范围内的只读格式检查、Clippy 或定向测试，记录命令与证据。涉及 Core 职责和宿主依赖方向时，另用 `rust.core-review` 做边界检查。

按影响排序发现，给出文件位置、触发条件、后果、最小修正和验证方式。源码变更由本次任务授权决定。
