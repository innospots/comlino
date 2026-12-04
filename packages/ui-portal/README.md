# @comlino/ui-portal

## 功能

Portal 终端用户端 Pactor 页面资源包。

当前页面：

- `comlino.portal.profile`：个人资料/偏好页占位。

页面仅包含 Pactor 原生 DSL；租户/空间/项目切换、菜单过滤由 `@comlino/portal` 与
`@comlino/web` 服务端逻辑提供。

## 使用

```yaml
web:
  modules:
    - '@comlino/ui-portal'
```

Portal preset 会将该模块加入 `config.web.modules` 示例配置；`webComponent` 解析并加载
`yaml/pages`。

## 如何挂载

- 应用配置 `web.modules` 声明包名。
- 或扩展 Manifest 的 `frontend.modules` 引用：

```yaml
frontend:
  modules:
    - id: comlino.portal-ui
      package: '@comlino/ui-portal'
      targets: [portal]
```

页面访问必须经过服务端页级授权；直接访问页面 URL 与调用业务 API 分别鉴权。

## 测试

资源加载与页面授权由 `packages/web/test` 覆盖；Portal 端到端由
`packages/console/test`、`tests/plugin-integration.test.ts` 覆盖。
