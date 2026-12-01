---
name: bifang-rust-core-review
description: 按已选范围只读审查毕方 Rust 项目的真实操作、Core 与适配器的职责及依赖方向，并核对测试证据。
---

# 审查 Rust Core 与适配器边界

先读 [Rust 工作区标准](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-core/SKILL.md) 与目标项目规则。

1. 固定项目根、源码提交或差异与审查范围。沿实际公开操作追踪适配器调用、Core 用例和验证。核对值域、跨字段约束、默认值、权限、幂等、状态转换及稳定错误的归属，同时识别协议、展示、设备偏好和 I/O 的宿主所有者。按真实行为与依赖方向评估薄层。
2. 需要依赖图证据时使用 [检查器](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-core-review/scripts/check_core_first.mjs)。它按项目识别一个 `_core` 与同前缀的 `_cli`、`_mcp`、`_gui`、`_nsh`，并沿依赖图检查引用的共享库。严格只读时使用与源码绑定的快照，运行 `node <检查器路径> --metadata-file <path>`。允许 Cargo 依赖解析时可使用 `--workspace-root <root>`，工具依据项目锁策略决定是否冻结。统一工作区中，指定成员目录检查该成员，指定 Workspace 根检查所有已登记的 Rust 项目。
3. 用现有测试证据核对 Core 成功及最高风险失败路径。依赖图只证明可机械检查的依赖方向。报告具体位置、触发情形、影响、最小修复方向和未证明项，修复交回当前项目实施流程。
