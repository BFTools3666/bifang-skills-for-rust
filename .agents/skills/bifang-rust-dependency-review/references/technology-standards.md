# 共用 Rust 技术标准

新功能需要相应能力时，按场景采用下列默认选型。选型标准是使用量大、社区活跃、已成为生态事实标准的库。已有项目沿用已确认的运行时、依赖、数据格式与锁策略。需要替换时，核对调用者与目标平台的兼容性，按依赖审查流程验证。依赖版本以项目锁和[共用候选记录](registry-candidates.json)为准，启用实际调用所需的最小特性。

| 场景 | 默认选型与用法 |
| --- | --- |
| 异步运行时 | 需要异步执行器、网络 I/O 或任务协调时用 Tokio。由宿主创建或提供运行时，共享库沿用调用方的运行时。按实际用途启用 `net`、`time`、`sync` 或 `fs` 等特性。 [Tokio](https://tokio.rs/) |
| 业务日期和时间 | 用 Jiff `Timestamp` 表示确定的时点，`ZonedDateTime` 表示带时区的业务日期时间，`civil::Date` 表示仅包含年月日的业务日期。跨 API、存储或消息边界时，保留合同中的时区、格式和精度。时区换算或账期涉及夏令时切换时，验证缺失和重复的本地时间。 [Jiff](https://docs.rs/jiff/1.1.0/jiff/) |
| 耗时、超时和期限 | 同步路径用 `std::time::Instant` 与 `Duration`，Tokio 异步路径用 `tokio::time`。业务生效与过期时点按 Jiff 类型处理。 [Tokio Instant](https://docs.rs/tokio/latest/tokio/time/struct.Instant.html) |
| 序列化 | 用 Serde 定义数据结构，JSON 边界使用 `serde_json`。在接口与存储边界依照合同处理键名和时间戳，复用已有序列化格式。 [Serde](https://serde.rs/) |
| 结构化日志 | 用 `tracing` 记录事件、关联字段和操作跨度。日志订阅器由宿主统一初始化。 [tracing](https://docs.rs/tracing/latest/tracing/) |
| 错误处理 | 库、领域层和调用方需要按类型分支的错误用 `thiserror` 定义枚举，在变体中保留来源错误。应用入口、启动装配和只需上报的错误用 `anyhow` 携带上下文。库的公开 API 不返回 `anyhow::Error`。需要汇总多个 SDK 或回调错误且调用方不分支时，可用 `Box<dyn Error + Send + Sync>`。 [thiserror](https://docs.rs/thiserror/latest/thiserror/) · [anyhow](https://docs.rs/anyhow/latest/anyhow/) |
| 配置 | 用 `config` 在启动时一次性读取环境变量、配置文件等来源，反序列化为带类型的设置结构，再显式传给各组件。凭据只从部署注入，设置结构不派生会打印凭据的 `Debug`。 [config](https://docs.rs/config/latest/config/) |
| 出站 HTTP | 用 `reqwest` 异步客户端，关闭默认特性并启用 `rustls`。在宿主内复用同一个 `Client`，为每次请求设置超时。 [reqwest](https://docs.rs/reqwest/latest/reqwest/) |
| 标识符 | 用 `uuid`。新建数据库主键和需要按时间排序的 ID 用 v7，与时间无关的随机标识用 v4。 [uuid](https://docs.rs/uuid/latest/uuid/) |
| 测试 | 单元与集成测试用内置 `#[test]`，异步测试用 `#[tokio::test]`。结构化输出的快照用 `insta`，外部 HTTP 依赖用 `wiremock` 模拟，需要真实数据库或中间件时用 `testcontainers`。命令行程序用 `assert_cmd`。 [insta](https://insta.rs/) · [wiremock](https://docs.rs/wiremock/latest/wiremock/) · [testcontainers](https://docs.rs/testcontainers/latest/testcontainers/) |
