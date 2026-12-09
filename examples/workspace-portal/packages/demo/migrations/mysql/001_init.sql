create table demo_workspace_note (
  note_id varchar(32) not null primary key,
  created_at datetime(3) not null,
  updated_at datetime(3) not null,
  created_by varchar(64) not null default 'system',
  updated_by varchar(64) not null default 'system',
  tenant_id varchar(32) not null,
  workspace_id varchar(32) not null,
  title varchar(128) not null,
  content varchar(512) not null,
  status varchar(16) not null default 'ACTIVE',
  index demo_workspace_note_tenant_id_index (tenant_id),
  index demo_workspace_note_workspace_id_index (workspace_id)
) engine=InnoDB default charset=utf8mb4;
