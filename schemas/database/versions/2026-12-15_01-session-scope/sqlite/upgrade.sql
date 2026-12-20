-- Persist the selected data scope on sessions (authoritative server-side copy).
alter table `ptl_session` add column `tenant_id` text null;
alter table `ptl_session` add column `workspace_id` text null;
alter table `ptl_session` add column `project_id` text null;
alter table `ptl_session` add column `scope_version` integer not null default 0;
alter table `ptl_session` add column `scope_updated_at` datetime null;
update `ptl_session` set `scope_version` = -1;

alter table `adm_session` add column `tenant_id` text null;
alter table `adm_session` add column `workspace_id` text null;
alter table `adm_session` add column `project_id` text null;
alter table `adm_session` add column `scope_version` integer not null default 0;
alter table `adm_session` add column `scope_updated_at` datetime null;
update `adm_session` set `scope_version` = -1;
