-- Add workspace memberships to an existing Console database.
create table `ptl_workspace_member` (
  `workspace_member_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `tenant_id` varchar(32) not null,
  `workspace_id` varchar(32) not null,
  `user_id` varchar(32) not null
) engine=InnoDB default charset=utf8mb4;
create index `ptl_workspace_member_tenant_id_index` on `ptl_workspace_member` (`tenant_id`);
create index `ptl_workspace_member_workspace_id_index` on `ptl_workspace_member` (`workspace_id`);
create unique index `ptl_workspace_member_workspace_id_user_id_unique` on `ptl_workspace_member` (`workspace_id`, `user_id`);
