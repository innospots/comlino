# Minimal 示例

演示一个不启用数据库、HTTP 服务和完整安全 provider 的 Cordis 应用，适合单独验证运行时和
贡献生命周期。

```bash
pnpm --filter @comlino/example-minimal dev
```

入口：`src/main.ts`。它加载 `config/application.dev.yaml`，以 `coreServices: false`
启动 `ComlinoApplication`，只挂载一个 `example.hello` 组件。
