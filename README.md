# bifang-skills-for-rust

毕方 Harness 的共用 Rust 标准。Rust Server、Tauri、NSH、CLI 和 MCP 通过能力前置关系加载本包，使用同一份 Core 工程基座、依赖准入、文件与进程合同和 Core 边界检查器。Rust 写法、代码审查和迁移接入 BeautifulRust 与 Rust-anything 的方法。各端拥有各自的运行时选型、依赖候选、宿主权限、适配器和打包路线。

| 能力 | 入口 |
| --- | --- |
| `rust.best-practices` | [Rust 写法与代码质量](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-best-practices/SKILL.md)，随 Core 加载，提供 deslop-please 结构检查与下游 AGENTS.md 规则 |
| `rust.core` | [Cargo 工作区与共享核心](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-core/SKILL.md) |
| `rust.dependency-review` | [SeaORM Entity、SeaQuery 和 Rustls 标准](.agents/skills/bifang-rust-dependency-review/references/technology-standards.md) · [Cargo 依赖与锁策略](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-dependency-review/SKILL.md) |
| `rust.file-operations` | [文件读写与数据保留](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-file-operations/SKILL.md) |
| `rust.external-process` | [外部进程生命周期](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-external-process/SKILL.md) |
| `rust.core-review` | [Core 与适配器边界审查](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-core-review/SKILL.md) |
| `rust.review` | [Rust 代码审查](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-review/SKILL.md)，按专项选择 |
| `rust.migration` | [迁移到 Rust 与行为对照](https://github.com/BFTools3666/bifang-skills-for-rust/blob/main/.agents/skills/bifang-rust-migration/SKILL.md)，按专项选择 |


## 与 Harness 协作

- Harness `push` 和 Git 能力包安装的 `pre-commit` 都调用 [结构检查脚本](.agents/skills/bifang-rust-best-practices/scripts/deslop.mjs)。钩子将它与 Harness 的 `lifecycle-io.mjs` 和本包的 Cargo 门禁装在同一目录，保持 `checkDeslop` 的参数和文件名稳定。
- [agent-rules.json](.agents/skills/bifang-rust-best-practices/references/agent-rules.json) 登记写入下游 `AGENTS.md` 的规则。项目已有等价的结构检查规则时，Harness 按 `satisfiedBy` 跳过。
- 变更这些接口时先合并本仓，再合并 Harness。 [能力归属与跨仓协作](https://github.com/BFTools3666/bifang-harness/blob/main/GUIDE.md#能力归属与跨仓协作)

## NSH 从零回归

维护 Harness、NSH 或 Rust 源码时，Harness 在 `branch sync` 或本地能力包校验成功后自动安装 `pre-commit`。跨仓修改先分别暂存，再依次提交。只改 NSH 文档、知识索引或 Skill 说明时，提交前合并三个暂存区的影响范围，仅对受影响的检索词、角色及关联 Skill 验证检索和加载。任一文件无法确定范围时，自动回退到完整检索和加载。模板、脚本、依赖或执行配置有改动时，自动从零创建项目并检查依赖图和原始警告。相同快照可跨仓复用通过记录，轻量结果不能代替全量回归。任一检查失败都会阻止提交。

纯文档提交复用 Harness 源码仓 `.git/bifang-nsh-check/knowledge-cache/` 中已核对的源码快照和能力包。只更新变化、缺失或损坏的部分。Git 批量读取暂存改动前后的内容。同一 Node 进程按缓存、筛选条件和角色复用索引，逐词检索并读取命中的指南。首次安装钩子时，macOS 和 Linux 会为同级仓库中已确认的配套能力包准备本地快照。提交时重新核对暂存区、来源和分支。配置、版本和清单摘要一致时复用 Git 文件清单，其他情况由 Git 重新读取。工作线程并行校验文件清单、内容和执行权限，检查前后都核对能力包和受管层。Windows 使用 Git 检出和索引核验。无法判断范围时完整检索和加载，验证失败或报告缺失都会拦截提交。报告中的 `cache.origins` 和 `cache.packs` 分别记录复用和重建的源码及能力包。全量回归始终从空缓存开始。

报告保存在 Harness 源码仓的 `.git/bifang-nsh-check/verification/results.json`，其中 `mode` 为 `knowledge` 表示只做检索和加载，为 `full` 表示全量回归。文档检查的 `scope` 为 `affected` 时，可在 `roles` 和 `skills` 查看关联项，为 `all` 时可从 `fallback` 查看回退原因。`timingsMs.total` 记录回归运行器耗时。衡量实际提交耗时时，从启动 `git commit` 计到命令结束。全量回归还可用 `commands[].durationMs` 定位慢命令，并在同级 `logs/` 查看原始日志。计时单位为毫秒。空模块、共享依赖和配套测试并行执行，各项耗时会重叠。两个项目使用不同的包名并共用设备构建目录。每个项目都单独检查工作区和两个运行器的锁文件与依赖图，核对共享依赖清理、未使用依赖警告和 macOS 链接器的 `__eh_frame section too large` 诊断。详见[NSH 从零验证](https://github.com/BFTools3666/bifang-harness/blob/main/GUIDE.md#nsh-从零验证)。

## 在 Harness 中使用

在 [bifang-harness](https://github.com/BFTools3666/bifang-harness) 检出目录执行。

```sh
node scripts/harness.mjs packs sync --pack rust
# 使用返回的 cache 路径作为 --cache-dir（查看全量地图时运行 packs sync）
node scripts/harness.mjs discover --pack rust --cache-dir "$pack_cache"
node scripts/harness.mjs discover --query deslop-please --pack rust --cache-dir "$pack_cache"
node scripts/harness.mjs load --select rust.core --cache-dir "$pack_cache"
node scripts/harness.mjs load --role developer --select rust.migration --cache-dir "$pack_cache"
```
