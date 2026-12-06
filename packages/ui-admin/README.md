# @comlino/ui-admin

`@comlino/ui-admin` 是 Admin 运营端的 **Pactor 服务端页面资源包**。

它只包含 Admin 页面 YAML，不包含 React 组件、CSS 或浏览器端 Module Runtime。

## 当前页面

| 页面 | 资源 | 数据源 |
|---|---|---|
| `comlino.admin.operations` | `operations.tenant:list` | `/api/operations/tenants` |
| `comlino.admin.tenants` | `operations.tenant:list` | `/api/operations/tenants` |
| `comlino.admin.users` | `operations.user:list` | `/api/operations/users` |
| `comlino.admin.audit` | `operations.audit:list` | `/api/operations/audit` |

这些是**基础运营页面**：

- 运营工作台用于入口导航；
- 租户/用户/审计页包含表格、筛选和分页；
- 不包含完整详情、删除或审批工作流。

页面只使用 Pactor 原生组件，不依赖自定义 React 组件。

## 如何使用

应用配置：

```yaml
web:
  enabled: true
  mode: development
  resourceRoot: ./apps/admin/src/server/yaml
  publicRoot: ./apps/admin/public
  hmr: false
  modules:
    - '@comlino/ui-console'
    - '@comlino/ui-admin'
```

`webComponent` 会解析 `@comlino/ui-admin/package.json`，扫描：

```text
<package>/yaml/
<package>/module/yaml/
```

并加载 `.page.yaml`。

### 直接传给 `webComponent`

```ts
webComponent({
  modules: [
    { id: '@comlino/ui-console', root: 'packages/ui-console' },
    { id: '@comlino/ui-admin', root: 'packages/ui-admin' }
  ]
})
```

### 通过扩展引用

```yaml
frontend:
  modules:
    - id: comlino.admin-ui
      package: '@comlino/ui-admin'
      targets: [admin]
```

## 页面如何到浏览器

```text
ui-admin/yaml/pages/*.page.yaml
        ↓
PactorResourceLoader
        ↓
WebHostService 授权
        ↓
GET /api/runtime/pages/:id
        ↓
JSON DSL
        ↓
浏览器 Pactor Runtime
```

YAML 不会作为静态文件暴露，也不会被前端直接 import。

## 常用错误页

标准 Admin 应用同时加载 `@comlino/ui-console`，由它提供通用错误页：

| 页面 | 用途 |
|---|---|
| `comlino.error.404` | 页面不存在 |
| `comlino.error.forbidden` | 无权限访问 |
| `comlino.error.internal` | 服务端页面加载失败 |

这些页面是 `public` 页面，用于前端在收到 404/403/500 后导航展示。
服务端不会自动重定向到这些页面；前端需要根据接口结果选择跳转。

## 和 Admin API 的关系

页面里的 `dataSource` 只是示例：

- `/api/operations/tenants`
- `/api/operations/users`
- `/api/operations/audit`

API 由 `@comlino/admin` 的 `AdminOperationsService` 注册；页面资源校验和 API
资源校验是两套独立边界。页面能打开不代表 API 一定返回数据。

## 当前边界

1. 只有服务端 YAML，没有 React/客户端 JS。
2. 页面是运营示例，不是完整后台产品。
3. 页面已带包内 sitemap；应用可扩展菜单/路径，但不能重复 id/path。
4. 样式、图片、字体不由本包托管。
5. 错误页由 `@comlino/ui-console` 提供，需同时加载该模块。
6. 页面访问权限和 `/api/operations/*` 权限分别校验。
