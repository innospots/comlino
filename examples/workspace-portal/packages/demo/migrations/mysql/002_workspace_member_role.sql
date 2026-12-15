create table demo_workspace_member_role (
  member_role_id varchar(32) not null primary key,
  created_at datetime(3) not null,
  updated_at datetime(3) not null,
  created_by varchar(64) not null default 'system',
  updated_by varchar(64) not null default 'system',
  tenant_id varchar(32) not null,
  workspace_id varchar(32) not null,
  user_id varchar(32) not null,
  role_code varchar(32) not null,
  binding_id varchar(64) null,
  unique key demo_workspace_member_role_workspace_id_user_id_unique (workspace_id, user_id),
  index demo_workspace_member_role_tenant_id_index (tenant_id),
  index demo_workspace_member_role_workspace_id_index (workspace_id)
) engine=InnoDB default charset=utf8mb4;
