# @comlino/ui-admin

## 功能

Admin 运营端 Pactor 页面资源包。

当前页面：

- `comlino.admin.operations`：运营入口（数据源 `/api/operations/tenants`）。

页面使用 Pactor 原生 DSL，服务端只返回授权后的 DSL；不包含远程 JS 或第二套 UI DSL。

## 使用

```yaml
web:
  modules:
    - '@comlino/ui-admin'
```

`webComponent` 从应用根解析 `package.json` 并加载 `yaml/pages`。Admin preset 的配置
已经声明 `@comlino/ui-admin`。

## 如何挂载

应用配置声明包名，或由 Admin preset 的 `config.web.modules` 带入。运营接口
`/api/operations/*` 由 `@comlino/admin` 的 `AdminOperationsService` 注册，访问前需要
`operations.*` 资源和 system scope 授权。

```ts
import { createAdminPreset } from '@comlino/admin'
const preset = createAdminPreset({ applicationId: 'admin-app', listen: true })
```

## 测试

- 资源加载：`packages/web/test`。
- 运营接口与授权：`tests/admin.test.ts`。
