create table demo_workspace_note (
  note_id text not null primary key,
  created_at datetime not null,
  updated_at datetime not null,
  created_by text not null default 'system',
  updated_by text not null default 'system',
  tenant_id text not null,
  workspace_id text not null,
  title text not null,
  content text not null,
  status text not null default 'ACTIVE'
);
create index demo_workspace_note_tenant_id_index on demo_workspace_note (tenant_id);
create index demo_workspace_note_workspace_id_index on demo_workspace_note (workspace_id);
