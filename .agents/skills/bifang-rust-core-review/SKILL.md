---
name: bifang-rust-core-review
description: 按已选范围只读审查毕方 Rust 项目的真实操作、端内边界与按需共享 Core 的依赖方向，并核对测试证据。
---

# 审查 Rust Core 与适配器边界

先读 [Rust 工作区标准](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-core/SKILL.md) 与目标项目规则。

1. 固定项目根、源码提交或差异与审查范围。沿实际公开操作追踪入口调用、内部实现或共享 Core 用例和验证。单端项目或仅在客户端实现的业务无需强拆 `_core`；只有需要 Rust 实现且会被多程序复用时才提取共享领域库到 `framework/`。核对值域、跨字段约束、默认值、权限、幂等、状态转换及稳定错误的归属，同时识别协议、展示、设备偏好和 I/O 的宿主所有者。
2. 需要依赖图证据时使用 [检查器](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-core-review/scripts/check_core_first.mjs)。它检查所有 `_cli`、`_mcp`、`_gui`、`_nsh` 适配器之间不得互相依赖；若项目包含 `_core` 或引用了 `framework/` 共享领域库，则沿依赖图验证共享库公开了 `lib` target 且不得反向引入接口框架或适配器。严格只读时使用与源码绑定的快照，运行 `node <检查器路径> --metadata-file <path>`。允许 Cargo 依赖解析时可使用 `--workspace-root <root>`，工具依据项目锁策略决定是否冻结。统一工作区中，指定成员目录检查该成员，指定 Workspace 根检查所有已登记的 Rust 项目。
3. 同一用例有多个消费者时，参阅[按需拆包与共享客户端协议](../bifang-rust-core/references/client-protocol.md)，比较实际共用的规则、报文和运行时。检查器通过仍须追踪协议库是否间接引入网络、数据库或设备驱动，核对升版预览和受影响的调用方。
4. 用现有测试证据核对成功及最高风险失败路径。报告具体位置、触发情形、影响、最小修复方向和未证明项，修复交回当前项目实施流程。
