# Minimal 示例

演示不启用数据库、HTTP 服务和完整安全 provider 的 Cordis 应用。

## 结构

```text
examples/minimal/
├── apps/standalone/
│   ├── config/application.dev.yaml
│   ├── src/app.ts                  # createMinimalApp
│   ├── src/main.ts
│   ├── test/app.test.ts
│   └── tsconfig.json
├── packages/hello/                 # example.hello 组件包
├── package.json
└── README.md
```

`createMinimalApp()` 使用 `coreServices: false`，组件来自
`@comlino/example-minimal-hello`。

## 运行

```bash
cd examples/minimal
pnpm dev
pnpm test
pnpm typecheck
```

没有数据库、HTTP 端口或 `.env` 依赖。
