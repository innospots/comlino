-- Add workspace memberships to an existing Console database.
create table `ptl_workspace_member` (`workspace_member_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `tenant_id` text not null, `workspace_id` text not null, `user_id` text not null);
create index `ptl_workspace_member_tenant_id_index` on `ptl_workspace_member` (`tenant_id`);
create index `ptl_workspace_member_workspace_id_index` on `ptl_workspace_member` (`workspace_id`);
create unique index `ptl_workspace_member_workspace_id_user_id_unique` on `ptl_workspace_member` (`workspace_id`, `user_id`);
