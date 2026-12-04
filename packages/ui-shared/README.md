# @comlino/ui-shared

## 功能

Comlino 公共 Pactor 服务端资源包，提供 Admin/Portal 共享的页面片段和基础页面。
它不依赖服务端实现，只包含 Pactor 原生 `yaml/` 资源与 `module/package.json`。

当前页面：

- `comlino.shared.home`：公共首页占位页面。

## 使用

包内资源位于：

```text
yaml/pages/shared-home.page.yaml
```

页面使用 Pactor 原生 DSL：

```yaml
dsl: '1.0'
page:
  id: comlino.shared.home
  title: Home
body:
  type: Page
  props:
    title: Comlino
```

## 如何挂载

在应用配置中声明模块包名：

```yaml
web:
  enabled: true
  resourceRoot: ./src/server/yaml
  publicRoot: ./public
  hmr: true
  modules:
    - '@comlino/ui-shared'
    - '@comlino/ui-console'
```

`webComponent` 会从应用根解析 `@comlino/ui-shared/package.json`，加载其 `yaml/pages`。
也可以由扩展 Manifest 引用：

```yaml
frontend:
  modules:
    - id: comlino.shared-ui
      package: '@comlino/ui-shared'
      targets: [admin, portal]
```

## 测试

资源由 `packages/web/test` 的 loader/Module 注册测试覆盖；该包本身不包含服务端代码。
