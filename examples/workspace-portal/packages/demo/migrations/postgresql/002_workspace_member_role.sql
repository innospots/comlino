create table demo_workspace_member_role (
  member_role_id varchar(32) not null primary key,
  created_at timestamp not null,
  updated_at timestamp not null,
  created_by varchar(64) not null default 'system',
  updated_by varchar(64) not null default 'system',
  tenant_id varchar(32) not null,
  workspace_id varchar(32) not null,
  user_id varchar(32) not null,
  role_code varchar(32) not null,
  binding_id varchar(64) null
);
create unique index demo_workspace_member_role_workspace_id_user_id_unique on demo_workspace_member_role (workspace_id, user_id);
create index demo_workspace_member_role_tenant_id_index on demo_workspace_member_role (tenant_id);
create index demo_workspace_member_role_workspace_id_index on demo_workspace_member_role (workspace_id);
