create table demo_project_task (
  task_id varchar(32) not null primary key,
  created_at timestamp not null,
  updated_at timestamp not null,
  created_by varchar(64) not null default 'system',
  updated_by varchar(64) not null default 'system',
  tenant_id varchar(32) not null,
  workspace_id varchar(32) not null,
  project_id varchar(32) not null,
  title varchar(128) not null,
  detail varchar(512) not null,
  status varchar(16) not null default 'OPEN'
);
create index demo_project_task_tenant_id_index on demo_project_task (tenant_id);
create index demo_project_task_workspace_id_index on demo_project_task (workspace_id);
create index demo_project_task_project_id_index on demo_project_task (project_id);
