# Admin 示例

Admin 独立运营身份域示例：Admin 与 Portal 不共享用户、Token、Session 或 Auth Key。
本例只启动 Admin 进程，展示受控 `operations.*` 接口。

```bash
cp .env.example .env
# 生成 base64 密钥并设置 BOOTSTRAP_ADMIN_PASSWORD
pnpm --filter @comlino/example-admin dev
# http://127.0.0.1:8091/docs
```

设置 `BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD` 后启动时只创建一次
super-admin 并绑定 system scope；没有内置弱密码账号。

主要接口：

```text
GET  /api/operations/tenants
GET  /api/operations/tenants/:id
POST /api/operations/tenants/:id/disable
GET  /api/operations/users
GET  /api/operations/audit
```

Admin 不调用 Portal HTTP；运营数据通过共享 Console 服务/Portal 表读取，生产环境需要
独立 Admin Auth Key 和最小数据库权限。
