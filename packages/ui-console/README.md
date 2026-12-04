# @comlino/ui-console

## 功能

Console 公共企业域的 Pactor 服务端页面资源，供 Admin/Portal 共用。

当前页面：

- `comlino.console.iam`：角色与权限（数据源 `/api/iam/roles`）。
- `comlino.console.tenants`：租户列表（`/api/tenants`）。
- `comlino.console.audit`：审计列表（`/api/audit/operations`）。
- 公共页面来自 `@comlino/ui-shared`。

页面资源位于 `yaml/pages/`，不包含 React/客户端 JS；客户端 Module 由 Pactor 构建阶段导入。

## 使用

应用配置：

```yaml
web:
  enabled: true
  resourceRoot: ./src/server/yaml
  publicRoot: ./public
  hmr: true
  modules:
    - '@comlino/ui-console'
```

`webComponent` 会解析包路径并加载 `yaml/pages`；页面访问仍由服务端
`pageResources`/`access.resource` 独立授权，菜单显隐不代替 API 权限。

## 如何挂载

1. 作为应用公共 UI 包：在 `config.web.modules` 中声明（推荐）。
2. 作为扩展的前端 Module：

```yaml
frontend:
  modules:
    - id: comlino.console-ui
      package: '@comlino/ui-console'
      targets: [admin, portal]
```

3. 直接使用 `webComponent({ modules: [{ id: '@comlino/ui-console', root: 'packages/ui-console' }] })`。

## 测试

页面 DSL 合法性由 `packages/web/test` 覆盖；服务端 API 授权由
`packages/console/test` 与 `tests/admin.test.ts` 覆盖。
