# 可选 provider 扩展

本目录预留给可选官方适配器，例如 Redis 缓存、S3 存储、OIDC/SSO、Vault/KMS、OTel
导出、通知渠道，以及知识库/报表/Agent 运行时等外部连接器。

它们**不内置**到框架核心。每个扩展必须：

- 使用与业务扩展相同的 `extension.yaml` Manifest 和不可变制品流程；
- 声明支持的数据库以及框架/Cordis/Pactor 版本范围；
- 通过公开端口提供真实服务（`ctx.cache`、`ctx.storage`、`ctx.security`、Auth Provider），
  不得 monkey-patch 主应用；
- 提供单元/契约测试和真实消费者示例；
- 不携带 Cordis/React/Pactor 私有副本，不加载远程 JS。

在出现真实消费者之前，不创建空 provider package。
