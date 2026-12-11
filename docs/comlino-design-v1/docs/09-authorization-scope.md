# 09 身份、角色、资源、绑定与字段权限

## 统一模型

RBAC + Scoped RoleBinding + ResourcePolicy + FieldPolicy。框架负责资源声明、角色与
绑定持久化、授权计算、字段策略和请求上下文；扩展只声明资源和领域数据归属，不新建
用户、角色或平行权限层。

资源码是授权身份，格式 `<extension>.<entity>:<action>`；`resource-catalog.yaml` 只
负责目录展示，不授予权限。Admin/Portal 使用独立 issuer/audience/key/session/roles，
默认拒绝，显式拒绝优先。

```mermaid
erDiagram
  PRINCIPAL ||--o{ ROLE_BINDING : assigned
  ROLE ||--o{ ROLE_BINDING : binds
  ROLE ||--o{ PERMISSION_GRANT : grants
  RESOURCE ||--o{ PERMISSION_GRANT : targets
  TENANT ||--o{ MEMBERSHIP : contains
  USER ||--o{ MEMBERSHIP : joins
  TENANT ||--o{ WORKSPACE : contains
  WORKSPACE ||--o{ PROJECT : contains
```

逻辑 ER 不代表物理外键。role binding 字段包含 subject、role、scope、tenant/workspace/
project、有效期和状态；grant 记录 resource、effect 与可选字段策略。绑定必须校验
角色与主体范围，禁止授予调用者自身没有且不可委派的资源。

## 概念

- **Principal**：已验证身份，不携带角色。
- **Realm**：Admin/Portal 独立身份域。
- **Scope**：请求所处位置：system/platform/tenant/workspace/project。
- **Ownership**：目标对象归属，不替代 Scope。
- **FieldPolicy**：`omit`/`mask`/`read`，在返回 DTO 前执行。

客户端提交的 tenant/workspace/project ID 不是授权证明；服务端必须校验 membership、
父级关系和 binding scope。

## 授权顺序

1. 认证并验证 app/realm、token/session 和 revocation。
2. 解析 scope，校验 tenant 有效、membership active、workspace/project 父关系。
3. 解析当前 realm 的 active role bindings，匹配 resource 与 scope。
4. 无 ALLOW 或命中 DENY 即拒绝；字段策略随匹配 grant 计算，不能跨 grant 组合。
5. 生成带内部品牌的 `AuthorizationContext`；Repository 同时强制 scope 与行谓词。
6. 角色/绑定/资源/租户状态变化后清空授权缓存；无法确定版本时 fail closed。

## 字段与数据范围

字段策略在 Result/DTO 边界执行；SECRET 字段默认 omit。写字段使用独立白名单。
列表、统计、导出、批量操作必须使用与读取相同的 tenant/scope 和行谓词；越权目标
统一 404/403，不泄露存在性。

## 运营访问

Admin 不自动拥有租户权限。跨租户运营接口使用 Admin 资源目录与 system scope，经
Console 共享领域服务访问数据，不调用 Portal HTTP，并记录 actor 与 target tenant。
Admin token 不能作为 Portal token 使用。

## 测试

覆盖跨 tenant/workspace/project 读写、scope header 篡改、角色过期/撤销、绑定越界、
字段策略合并、Admin/Portal token 互拒、未声明路由和缓存失效；断言拒绝时 handler
未执行且无数据副作用。
