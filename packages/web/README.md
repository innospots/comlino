# @comlino/web

## 功能

Pactor 全栈 Web 适配层，负责服务端资源与原生协议，不引入第二套前端 DSL。

- `PactorResourceLoader`：加载 `pages/`、`yaml/pages/`、`src/server/yaml/pages/`、
  `sitemap.yaml`、layouts、fragments；校验 DSL 版本、page.id、body/children；检测重复
  page id 和路径穿越。
- `WebHostService`：返回 Pactor 原生 bootstrap：
  `app/user/permissions/menus/layout/locale/timezone/modules`；页面按独立资源授权。
- `webComponent`：挂载 `/api/runtime/bootstrap`、`/api/runtime/pages/:id`、
  `/api/runtime/sitemap`、`/api/runtime/modules`。
- `createViteDevMiddleware`：可选 Vite middleware 适配器，不启动第二个端口。
- Module 注册：支持包名 `@comlino/ui-*` 的 `yaml/pages` 资源。

## 使用

### 页面 YAML

```yaml
dsl: '1.0'
page:
  id: crm.customer.list
  title: 客户列表
access:
  type: resource
  resource: crm.customer:list
body:
  type: Page
  props:
    title: 客户列表
  children:
    - type: Table
      props:
        dataSource: /api/crm/customers
```

`access.type: public` 允许匿名；`resource` 必须由当前用户的有效资源集合覆盖；
没有 access 声明的页面默认要求登录。

### 加载资源

```ts
import { PactorResourceLoader, WebHostService } from '@comlino/web'

const loader = new PactorResourceLoader()
await loader.load('apps/portal/src/server/yaml')
const host = new WebHostService({
  applicationId: 'my-app',
  loader,
  pageResources: new Map([['crm.customer.list', 'crm.customer:list']])
})
const page = await host.page('crm.customer.list', requestContext)
```

## 如何挂载

```ts
import { webComponent } from '@comlino/web'
import { apiComponent, httpComponent } from '@comlino/service'

const app = new ComlinoApplication({
  // ...
  components: [
    apiComponent(),
    webComponent({
      root: 'apps/portal/src/server/yaml',
      modules: [{ id: '@comlino/ui-console', root: 'packages/ui-console' }]
    }),
    httpComponent({ listen: true, after: ['web'] })
  ]
})
```

要点：

- `webComponent` 依赖 `config`、`i18n`、`api`；可选依赖 Console 的 `navigation`/`iam`
  做菜单与权限过滤，缺失时返回空菜单/空权限。
- 必须位于 `httpComponent` 之前，并在 HTTP 的 `after` 中加入 `web`，否则 API 会先 freeze。
- 页面资源映射默认来自 contribution snapshot 的 `pages`；扩展贡献 `registrar.pages(...)` 即可。
- `config.web.modules` 中的包名会从应用根解析 `package.json` 并加载其 `yaml/pages`。
- 服务端 YAML 不走静态目录；只通过授权 API 返回。
- 生产静态文件由 `httpComponent.static` 托管，SPA fallback 只处理 GET/HEAD HTML 导航。

## 协议

| 路径 | 说明 |
|---|---|
| `/api/runtime/bootstrap` | 用户、权限、菜单、layout、locale、modules |
| `/api/runtime/pages/:id` | 单页 DSL（独立授权） |
| `/api/runtime/sitemap` | 按权限过滤的 sitemap |
| `/api/runtime/modules` | 已注册 Module 列表 |

## 测试

```bash
pnpm vitest run packages/web/test
```

覆盖页面/fragment/sitemap 加载、重复 page id、非法 DSL、Module 注册、菜单权限过滤、
页级授权和未知页面 404。

## 边界

精确 Pactor Module Pack descriptor、Next starter fixtures、同端口 Vite HMR upgrade
需要在 G0 从锁定上游源码提取；当前实现不伪造未核对字段。
