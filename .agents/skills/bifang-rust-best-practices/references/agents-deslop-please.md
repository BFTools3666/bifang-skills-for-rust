## Rust 代码结构检查

- 在 Cargo 工作区根目录运行 `deslop-please --lang rust` 检查 Rust 代码结构。沿用仅检查 Rust 的 0.1.x 版本时运行 `deslop-please`。按本轮范围附加 crate 或模块名可缩小检查范围。工具按需全局安装，命令为 `cargo install deslop-please`。安装后使用 `deslop-please --version` 确认版本，并核对 PATH 中解析到的可执行文件。 [deslop-please 上游说明](https://github.com/deterministic-machines/deslop-please)
- 从职责和调用关系出发修复诊断成因，保持模块内部实现集中、对外接口精简。
  - `module-cycle` 和 `tangle` 先明确抽象层级和各模块职责，再调整依赖方向。
  - `field-leak` 和 `shallow-module` 先梳理字段或函数的用途和调用模式，再通过窄接口统一封装相关细节。
  - 用结构图向用户说明修改前和拟调整后的模块职责及依赖关系。
