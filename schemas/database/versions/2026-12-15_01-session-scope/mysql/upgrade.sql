-- Persist the selected data scope on sessions (authoritative server-side copy).
alter table `ptl_session` add column `tenant_id` varchar(32) null;
alter table `ptl_session` add column `workspace_id` varchar(32) null;
alter table `ptl_session` add column `project_id` varchar(32) null;
alter table `ptl_session` add column `scope_version` int not null default 0;
alter table `ptl_session` add column `scope_updated_at` datetime(3) null;
update `ptl_session` set `scope_version` = -1;

alter table `adm_session` add column `tenant_id` varchar(32) null;
alter table `adm_session` add column `workspace_id` varchar(32) null;
alter table `adm_session` add column `project_id` varchar(32) null;
alter table `adm_session` add column `scope_version` int not null default 0;
alter table `adm_session` add column `scope_updated_at` datetime(3) null;
update `adm_session` set `scope_version` = -1;
