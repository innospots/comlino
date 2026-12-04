# Admin / Portal 示例

一个可运行的双进程应用，共享同一个 SQLite 数据库。Admin 与 Portal 使用独立身份域、
Auth Key 和数据库访问路径。

```bash
cp .env.example .env
# 编辑 .env：生成 base64 密钥并设置强 bootstrap 密码
pnpm --filter @comlino/example-admin-portal dev
# Admin  http://127.0.0.1:8081/docs
# Portal http://127.0.0.1:8082/docs
```

只有设置了 `BOOTSTRAP_ADMIN_USERNAME` 和 `BOOTSTRAP_ADMIN_PASSWORD` 才会创建 bootstrap
管理员；不存在内置 `admin/admin`。

## 安装 customer 扩展

```bash
# 在 examples/admin-portal 目录执行
pnpm exec comlino extension install modules/customer --root .
pnpm exec comlino extension enable example.customer --target portal --root .
pnpm exec comlino extension plan --root . --out plan.json
pnpm exec comlino extension apply plan.json --root .
# 重启 portal 进程
```

`modules/customer` 是预构建的本地扩展。真实仓库中应由 CI 构建并打包为 ZIP/TGZ；
应用 `main.ts` 不 import 它的源码或路由。安装后通过
`loadDeployment()` 加载贡献与组件，无需修改主工程。

## 结构

```text
apps/admin/      Admin 服务端入口与配置
apps/portal/     Portal 服务端入口与配置
modules/customer/ 本地 customer 扩展（预构建 dist）
config/          extensions.yaml / extensions.lock.yaml
data/            共享 SQLite 数据目录（运行时生成）
scripts/dev.ts   同时启动两端并加载 .env
```

## 切换数据库

`apps/admin/config/application.<profile>.yaml` 与 `apps/portal` 对应文件必须使用相同的
MySQL/PostgreSQL 数据库和一致驱动，但使用不同的数据库账号。生产环境通过迁移任务建表，
不要使用 `createSchema`。
