# @comlino/example-project-demo

Project 级全栈 Pactor 扩展包示例，可单独打包、安装到启用 project capability 的
Portal。

## 包含内容

- **领域后端**：`src/server/task/{domain,repository,service,endpoint}`；实体、模型、请求、VO、状态码各一个文件，每个 endpoint 一个文件。业务错误使用 `PROJECT_TASK.*`。
- **模块 API**：`GET/POST /api/modules/example.project.demo/tasks`，资源
  `example.project.demo.task:manage`，scope `project`。
- **数据库**：`demo_project_task`，包含 tenant/workspace/project 列，提供
  sqlite / mysql / postgresql 迁移。
- **自定义前端**：`src/client/task/` 下的 `ProjectTaskBoard` 组件、props 类型、独立 `styles.css` 与 messages。
- **自定义图片**：`public/logo.svg`，构建后进入 `dist-module/assets`，通过
  `/modules/<extension-id>/<version>/logo.svg` 访问。
- **Pactor 页面**：`src/pages/task/overview.page.yaml` 使用自定义组件、图片和模块 API。

## 构建与打包

```bash
pnpm build      # 后端 dist + 前端 dist-module
pnpm pack       # build 后生成 dist/example.project.demo-0.1.0.tgz
pnpm test       # 服务层单元测试
```

产物：

```text
dist/server/                  # contributions/component + task/{domain,repository,service,endpoint}
dist-module/client/           # 自定义 React 组件、CSS 与 sourcemap
dist-module/dsl/              # 页面 DSL，图片 URL 已改写为模块资源路径
dist-module/assets/logo.svg   # 自定义图片
dist/example.project.demo-0.1.0.tgz
```

## 安装

```bash
comlino --root <example-root> extension install \
  packages/demo/dist/example.project.demo-0.1.0.tgz --target portal
comlino --root <example-root> extension plan --target portal --out .plan.json
comlino --root <example-root> extension apply .plan.json
```

应用侧需要在依赖中提供扩展运行所需的共享包（`@comlino/base`、`@comlino/core`、
`@comlino/service`、`cordis`、`@mikro-orm/*`、`reflect-metadata`）。宿主 app
还需要依赖本包，Vite 才能通过 `frontend.modules[].package` 发现并打包客户端。
