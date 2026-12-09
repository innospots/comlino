create table demo_workspace_note (
  note_id varchar(32) not null primary key,
  created_at timestamp not null,
  updated_at timestamp not null,
  created_by varchar(64) not null default 'system',
  updated_by varchar(64) not null default 'system',
  tenant_id varchar(32) not null,
  workspace_id varchar(32) not null,
  title varchar(128) not null,
  content varchar(512) not null,
  status varchar(16) not null default 'ACTIVE'
);
create index demo_workspace_note_tenant_id_index on demo_workspace_note (tenant_id);
create index demo_workspace_note_workspace_id_index on demo_workspace_note (workspace_id);
