# @comlino/ui-portal

## 功能

Portal 终端用户端 Pactor 页面资源包。

当前页面：

| 页面 | 资源 | 数据源 |
|---|---|---|
| `comlino.portal.profile` | 缺省私有 | — |
| `comlino.identity.account` | 缺省私有（登录即可） | `/api/auth/me`、`/api/auth/password`、`/api/auth/logout` |
| `comlino.identity.sessions` | 缺省私有（登录即可） | `/api/auth/sessions` |
| `comlino.identity.preferences` | `profile.setting:read` | `/api/profile/preferences` |

页面仅包含 Pactor 原生 DSL；租户/空间/项目切换、菜单过滤由 `@comlino/portal` 与
`@comlino/web` 服务端逻辑提供。公共首页和错误页在 `@comlino/ui-shared`。

## 使用

```yaml
web:
  modules:
    - '@comlino/ui-portal'
    - '@comlino/ui-shared'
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
自助页不声明 `access`，缺省即“需要登录”；它们不按资源码裁剪，因为每个用户只读取
自己的账号数据。

## 页面如何到浏览器

```text
ui-portal/yaml/pages/*.page.yaml
        ↓
PactorResourceLoader
        ↓
WebHostService 授权
        ↓
GET /api/pages/:id
        ↓
JSON DSL
        ↓
浏览器 Pactor Runtime
```

YAML 不会作为静态文件暴露，也不会被前端直接 import。

## 当前边界

1. 只有服务端 YAML，没有 React/客户端 JS。
2. 页面是基础自助示例，不包含完整产品工作流。
3. 页面已带包内 sitemap；该 sitemap 只声明页面路由，菜单必须在应用 sitemap 中定义，不能重复 id/path。
4. 公共首页与错误页由 `@comlino/ui-shared` 提供。
5. 页面访问权限和业务 API 权限分别校验。

## 测试

资源加载与页面授权由 `packages/web/test` 覆盖；Portal 端到端由
`packages/console/test`、`tests/plugin-integration.test.ts` 覆盖。
