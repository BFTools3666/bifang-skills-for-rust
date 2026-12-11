# 共用 Rust 技术标准

新功能需要相应能力时，按场景采用下列默认选型。已有项目沿用已确认的运行时、依赖、数据格式与锁策略。需要替换时，核对调用者与目标平台的兼容性，按依赖审查流程验证。依赖版本以项目锁和[共用候选记录](registry-candidates.json)为准，启用实际调用所需的最小特性。

| 场景 | 默认选型与用法 |
| --- | --- |
| 异步运行时 | 需要异步执行器、网络 I/O 或任务协调时用 Tokio。由宿主创建或提供运行时，共享库沿用调用方的运行时。按实际用途启用 `net`、`time`、`sync` 或 `fs` 等特性。 [Tokio](https://tokio.rs/) |
| 业务日期和时间 | 用 Jiff `Timestamp` 表示确定的时点，`ZonedDateTime` 表示带时区的业务日期时间，`civil::Date` 表示仅包含年月日的业务日期。跨 API、存储或消息边界时，保留合同中的时区、格式和精度。时区换算或账期涉及夏令时切换时，验证缺失和重复的本地时间。 [Jiff](https://docs.rs/jiff/1.1.0/jiff/) |
| 耗时、超时和期限 | 同步路径用 `std::time::Instant` 与 `Duration`，Tokio 异步路径用 `tokio::time`。业务生效与过期时点按 Jiff 类型处理。 [Tokio Instant](https://docs.rs/tokio/latest/tokio/time/struct.Instant.html) |
| 序列化 | 用 Serde 定义数据结构，JSON 边界使用 `serde_json`。在接口与存储边界依照合同处理键名和时间戳，复用已有序列化格式。 [Serde](https://serde.rs/) |
| 结构化日志 | 用 `tracing` 记录事件、关联字段和操作跨度。日志订阅器由宿主统一初始化。 [tracing](https://docs.rs/tracing/latest/tracing/) |
