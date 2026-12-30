# Windows 目录路径的等价与去重

多个入口枚举已存在的本地目录时，用相同的规则生成比较键。保留原始路径供显示和诊断。先检查允许的路径类型和访问范围，按项目的链接策略解析目录，再核对实际目标。解析失败时区分不存在、不可访问和无法判断。路径去重不能替代访问控制。

- 对允许解析的根目录使用 `std::fs::canonicalize`，用 `Path` 或 `PathBuf` 比较，避免对字符串统一转小写、替换分隔符或有损转换。Windows 上返回值可能采用扩展长度路径语法。仅需区分目录时可先对根去重，再遍历各自的子项。[Rust canonicalize](https://doc.rust-lang.org/std/fs/fn.canonicalize.html)
- 兼容普通盘符旧路径时，先按 `Component::Prefix` 区分 `Disk`、`VerbatimDisk`、UNC 和设备命名空间。不要全局删除 `\\?\` 前缀。遇到尾随空格或点的组件，也不能假定两种拼法等价。需要兼容时，仅在能证明两个输入指向同一目标时复用旧键。[Windows 命名空间](https://learn.microsoft.com/windows/win32/fileio/naming-a-file) · [Rust Prefix](https://doc.rust-lang.org/std/path/enum.Prefix.html)
- 若需要跨重命名或硬链接识别同一个对象，改用目标文件系统支持的对象标识。规范路径只描述本次解析结果。

## 最小回归

在隔离目录创建 `a/data` 和 `b/data`。将第一项的普通路径和规范路径、第二项的普通路径交给同一入口，应得到两个根。增加不存在的路径，验证不会当作已存在的根。用纯路径解析检查 UNC、设备路径、尾随点和空格，不连接网络或打开设备。实际盘符与扩展路径的等价性在 Windows 验证。

[目录身份回归](examples/directory_identity.rs)在空临时目录中运行。Windows 专属用例只解析路径语法。
