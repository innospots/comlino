# 模板目录

CLI 在 `packages/cli/src/commands.ts` 中以代码方式生成应用/扩展模板，以便统一校验名称、
避免路径穿越，并保持 package/lock 版本一致。支持的入口是：

```bash
comlino create
comlino generate extension
comlino generate domain
```

Golden file 与端到端 CLI 测试位于 `packages/cli/test`。
