---
name: bifang-rust-external-process
description: 为毕方 Rust 项目接入已确认的外部程序，核对计划内的可执行文件、参数、超时取消、输出上限及回收。
---

# Rust 外部进程

只有真实能力依赖进程时使用。沿用项目已有运行时，先读 [外部进程合同](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-external-process/references/external-process.md)。

1. 确认程序及支持版本、发现方式、路径和参数边界、超时、取消、输出上限与副作用。会改变产品边界的缺失事实由当前项目流程确认。
2. 具体驱动以参数向量启动程序并拥有子进程的生命周期，负责超时、取消、输出限制和回收。Core 解释标准化结果、定义稳定错误并实施领域流程；宿主调用边界负责结果转换。
3. 运行 Core 结果解释测试及受影响驱动与宿主映射的回归。覆盖缺失依赖、非零退出和适用的超时、取消或参数失败；真实进程使用受控夹具。

交回程序与参数边界、进程所有者、失败映射、实际测试及未验证平台。移除功能时核对其专用驱动、特性和依赖的剩余消费者。
