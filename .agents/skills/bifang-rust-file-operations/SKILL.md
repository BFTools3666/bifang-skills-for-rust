---
name: bifang-rust-file-operations
description: 为毕方 Rust 项目的实际文件功能确定读写范围、覆盖、原子写入、失败恢复与数据保留验证。
---

# Rust 文件操作

Windows 下多个入口枚举同一目录时，核对[路径等价与去重](references/windows-paths.md)。涉及并发写入、原子替换或崩溃恢复时补读[文件提交与恢复](references/file-recovery.md)。

先读 [文件操作合同](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-file-operations/references/file-operations.md) 的相关部分，确认对象、允许范围、冲突与覆盖策略、权限和部分失败后的恢复。缺失且会改变产品行为的策略由项目当前实施流程确认。

1. 在 Core 实现领域策略和稳定错误，具体 I/O 由真实驱动负责。使用标准库和已有依赖，按实际消费者需要抽取接口。
2. 按所选宿主的接线规范转译领域结果及错误。保留已批准的数据语义和范围。
3. 在隔离的临时目录验证成功及最高风险失败，覆盖适用的冲突、部分写入、无效内容或权限失败，并证明原有数据保留。复核实际调用和错误映射。

交回读写范围、失败和覆盖策略、Core 与宿主映射、实际测试及未验证平台。
