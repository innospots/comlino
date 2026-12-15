create table demo_workspace_member_role (
  member_role_id text not null primary key,
  created_at datetime not null,
  updated_at datetime not null,
  created_by text not null default 'system',
  updated_by text not null default 'system',
  tenant_id text not null,
  workspace_id text not null,
  user_id text not null,
  role_code text not null,
  binding_id text null
);
create unique index demo_workspace_member_role_workspace_id_user_id_unique on demo_workspace_member_role (workspace_id, user_id);
create index demo_workspace_member_role_tenant_id_index on demo_workspace_member_role (tenant_id);
create index demo_workspace_member_role_workspace_id_index on demo_workspace_member_role (workspace_id);
