create table demo_project_task (
  task_id text not null primary key,
  created_at datetime not null,
  updated_at datetime not null,
  created_by text not null default 'system',
  updated_by text not null default 'system',
  tenant_id text not null,
  workspace_id text not null,
  project_id text not null,
  title text not null,
  detail text not null,
  status text not null default 'OPEN'
);
create index demo_project_task_tenant_id_index on demo_project_task (tenant_id);
create index demo_project_task_workspace_id_index on demo_project_task (workspace_id);
create index demo_project_task_project_id_index on demo_project_task (project_id);
