-- Comlino default console schema
-- dialect: sqlite
-- 由 scripts/generate-db-schema.mjs 从当前 ORM 实体生成，请勿手工编辑。

create table `adm_api_key` (`api_key_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `user_id` text not null, `name` text not null, `key_hash` text not null, `prefix` text not null, `expires_at` datetime null, `last_used_at` datetime null, `revoked_at` datetime null);
create index `adm_api_key_user_id_index` on `adm_api_key` (`user_id`);
create unique index `adm_api_key_key_hash_unique` on `adm_api_key` (`key_hash`);

create table `adm_credential` (`credential_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `application_id` text not null, `user_id` text not null, `type` text not null default 'password', `identifier` text not null, `secret_hash` text not null, `status` text not null default 'ACTIVE', `expires_at` datetime null, `last_used_at` datetime null);
create index `adm_credential_user_id_index` on `adm_credential` (`user_id`);
create unique index `adm_credential_application_id_type_identifier_unique` on `adm_credential` (`application_id`, `type`, `identifier`);

create table `adm_login_log` (`login_log_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `application_id` text not null, `event_id` text not null, `user_id` text null, `username` text null, `success` integer not null, `code` text not null, `ip` text null, `user_agent` text null, `occurred_at` datetime not null);
create index `adm_login_log_application_id_index` on `adm_login_log` (`application_id`);
create index `adm_login_log_occurred_at_index` on `adm_login_log` (`occurred_at`);
create unique index `adm_login_log_event_id_unique` on `adm_login_log` (`event_id`);

create table `adm_navigation` (`navigation_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `application_id` text not null, `parent_id` text null, `code` text not null, `label_key` text not null, `label_override` text null, `icon` text null, `path` text null, `page_id` text null, `resource_key` text null, `sort_order` integer not null default 0, `enabled` integer not null default true, `system` integer not null default true);
create index `adm_navigation_application_id_index` on `adm_navigation` (`application_id`);
create index `adm_navigation_resource_key_index` on `adm_navigation` (`resource_key`);
create unique index `adm_navigation_application_id_code_unique` on `adm_navigation` (`application_id`, `code`);

create table `adm_operation_log` (`operation_log_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `application_id` text not null, `event_id` text not null, `actor_id` text not null, `actor_kind` text not null, `action` text not null, `resource` text not null, `target_id` text null, `scope_key` text not null, `tenant_id` text not null default '', `result_code` text not null, `success` integer not null, `request_id` text null, `trace_id` text null, `duration_ms` integer null, `detail_json` json null, `occurred_at` datetime not null);
create index `adm_operation_log_application_id_index` on `adm_operation_log` (`application_id`);
create index `adm_operation_log_resource_index` on `adm_operation_log` (`resource`);
create index `adm_operation_log_occurred_at_index` on `adm_operation_log` (`occurred_at`);
create unique index `adm_operation_log_event_id_unique` on `adm_operation_log` (`event_id`);

create table `adm_role_binding` (`role_binding_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `application_id` text not null, `role_id` text not null, `subject_type` text not null, `subject_id` text not null, `scope_type` text not null default 'tenant', `tenant_id` text not null default '', `organization_id` text null, `workspace_id` text null, `project_id` text null, `valid_from` datetime null, `valid_until` datetime null, `status` text not null default 'ACTIVE');
create index `adm_role_binding_application_id_index` on `adm_role_binding` (`application_id`);
create index `adm_role_binding_role_id_index` on `adm_role_binding` (`role_id`);
create index `adm_role_binding_subject_id_index` on `adm_role_binding` (`subject_id`);

create table `adm_role` (`role_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `application_id` text not null, `tenant_id` text not null default '', `code` text not null, `name` text not null, `description` text null, `status` text not null default 'ACTIVE', `system` integer not null default false);
create index `adm_role_application_id_index` on `adm_role` (`application_id`);
create unique index `adm_role_application_id_tenant_id_code_unique` on `adm_role` (`application_id`, `tenant_id`, `code`);

create table `adm_session` (`session_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `user_id` text not null, `session_hash` text not null, `issued_at` datetime not null, `expires_at` datetime not null, `revoked_at` datetime null, `auth_version` integer not null default 1, `csrf_hash` text null, `ip` text null, `user_agent` text null);
create index `adm_session_user_id_index` on `adm_session` (`user_id`);
create unique index `adm_session_session_hash_unique` on `adm_session` (`session_hash`);

create table `adm_user` (`user_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `application_id` text not null, `username_normalized` text not null, `display_name` text not null, `email_normalized` text null, `status` text not null default 'ACTIVE', `locale` text not null default 'zh-CN', `timezone` text not null default 'UTC', `last_login_at` datetime null);
create index `adm_user_application_id_index` on `adm_user` (`application_id`);
create unique index `adm_user_application_id_username_normalized_unique` on `adm_user` (`application_id`, `username_normalized`);

create table `cm_data_policy` (`data_policy_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `application_id` text not null, `realm` text not null, `tenant_id` text not null default '', `resource_key` text not null, `kind` text not null default 'CUSTOM', `expression_json` json null, `field_policy_json` json null, `version` integer not null default 1, `status` text not null default 'ACTIVE');
create index `cm_data_policy_application_id_index` on `cm_data_policy` (`application_id`);
create unique index `cm_data_policy_application_id_realm_resource_key_kind_tenant_id_unique` on `cm_data_policy` (`application_id`, `realm`, `resource_key`, `kind`, `tenant_id`);

create table `cm_dictionary` (`dictionary_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `application_id` text not null, `scope_key` text not null default 'app', `namespace` text not null, `code` text not null, `label_key` text not null, `status` text not null default 'ACTIVE', `system` integer not null default true);
create unique index `cm_dictionary_application_id_scope_key_namespace_code_unique` on `cm_dictionary` (`application_id`, `scope_key`, `namespace`, `code`);

create table `cm_dictionary_item` (`dictionary_item_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `dictionary_id` text not null, `value` text not null, `label_key` text null, `label_i18n` json not null, `sort_order` integer not null default 0, `status` text not null default 'ACTIVE');
create unique index `cm_dictionary_item_dictionary_id_value_unique` on `cm_dictionary_item` (`dictionary_id`, `value`);

create table `cm_file` (`file_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `application_id` text not null, `realm` text not null, `scope_key` text not null, `tenant_id` text not null default '', `owner_id` text not null, `object_key` text not null, `name` text not null, `mime` text not null default 'application/octet-stream', `size` bigint not null default '0', `digest` text not null, `status` text not null default 'ACTIVE');
create index `cm_file_application_id_index` on `cm_file` (`application_id`);
create index `cm_file_scope_key_index` on `cm_file` (`scope_key`);
create unique index `cm_file_object_key_unique` on `cm_file` (`object_key`);

create table `ptl_invitation` (`invitation_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `tenant_id` text not null, `token_hash` text not null, `invited_identity` text not null, `role_template_ref` text null, `expires_at` datetime not null, `consumed_at` datetime null, `invited_by` text null, `status` text not null default 'PENDING');
create index `ptl_invitation_tenant_id_index` on `ptl_invitation` (`tenant_id`);
create unique index `ptl_invitation_token_hash_unique` on `ptl_invitation` (`token_hash`);

create table `ptl_membership` (`membership_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `tenant_id` text not null, `user_id` text not null, `status` text not null default 'ACTIVE', `joined_at` datetime not null, `invited_by` text null);
create index `ptl_membership_tenant_id_index` on `ptl_membership` (`tenant_id`);
create index `ptl_membership_user_id_index` on `ptl_membership` (`user_id`);
create unique index `ptl_membership_tenant_id_user_id_unique` on `ptl_membership` (`tenant_id`, `user_id`);

create table `ptl_organization` (`organization_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `tenant_id` text not null, `parent_id` text null, `code` text not null, `name` text not null, `status` text not null default 'ACTIVE');
create index `ptl_organization_tenant_id_index` on `ptl_organization` (`tenant_id`);
create unique index `ptl_organization_tenant_id_parent_id_code_unique` on `ptl_organization` (`tenant_id`, `parent_id`, `code`);

create table `ptl_org_member` (`organization_member_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `tenant_id` text not null, `organization_id` text not null, `user_id` text not null, `status` text not null default 'ACTIVE');
create unique index `ptl_org_member_organization_id_user_id_unique` on `ptl_org_member` (`organization_id`, `user_id`);

create table `cm_permission_grant` (`grant_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `application_id` text not null, `realm` text not null, `role_id` text not null, `resource_key` text not null, `effect` text not null default 'ALLOW', `data_policy_id` text null, `field_policy_id` text null, `field_policy` json null);
create index `cm_permission_grant_application_id_index` on `cm_permission_grant` (`application_id`);
create index `cm_permission_grant_role_id_index` on `cm_permission_grant` (`role_id`);
create unique index `cm_permission_grant_application_id_realm_role_id_resource_key_unique` on `cm_permission_grant` (`application_id`, `realm`, `role_id`, `resource_key`);

create table `ptl_api_key` (`api_key_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `user_id` text not null, `name` text not null, `key_hash` text not null, `prefix` text not null, `expires_at` datetime null, `last_used_at` datetime null, `revoked_at` datetime null);
create index `ptl_api_key_user_id_index` on `ptl_api_key` (`user_id`);
create unique index `ptl_api_key_key_hash_unique` on `ptl_api_key` (`key_hash`);

create table `ptl_credential` (`credential_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `application_id` text not null, `user_id` text not null, `type` text not null default 'password', `identifier` text not null, `secret_hash` text not null, `status` text not null default 'ACTIVE', `expires_at` datetime null, `last_used_at` datetime null);
create index `ptl_credential_user_id_index` on `ptl_credential` (`user_id`);
create unique index `ptl_credential_application_id_type_identifier_unique` on `ptl_credential` (`application_id`, `type`, `identifier`);

create table `ptl_login_log` (`login_log_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `application_id` text not null, `event_id` text not null, `user_id` text null, `username` text null, `success` integer not null, `code` text not null, `ip` text null, `user_agent` text null, `occurred_at` datetime not null);
create index `ptl_login_log_application_id_index` on `ptl_login_log` (`application_id`);
create index `ptl_login_log_occurred_at_index` on `ptl_login_log` (`occurred_at`);
create unique index `ptl_login_log_event_id_unique` on `ptl_login_log` (`event_id`);

create table `ptl_navigation` (`navigation_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `application_id` text not null, `parent_id` text null, `code` text not null, `label_key` text not null, `label_override` text null, `icon` text null, `path` text null, `page_id` text null, `resource_key` text null, `sort_order` integer not null default 0, `enabled` integer not null default true, `system` integer not null default true);
create index `ptl_navigation_application_id_index` on `ptl_navigation` (`application_id`);
create index `ptl_navigation_resource_key_index` on `ptl_navigation` (`resource_key`);
create unique index `ptl_navigation_application_id_code_unique` on `ptl_navigation` (`application_id`, `code`);

create table `ptl_operation_log` (`operation_log_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `application_id` text not null, `event_id` text not null, `actor_id` text not null, `actor_kind` text not null, `action` text not null, `resource` text not null, `target_id` text null, `scope_key` text not null, `tenant_id` text not null default '', `result_code` text not null, `success` integer not null, `request_id` text null, `trace_id` text null, `duration_ms` integer null, `detail_json` json null, `occurred_at` datetime not null);
create index `ptl_operation_log_application_id_index` on `ptl_operation_log` (`application_id`);
create index `ptl_operation_log_resource_index` on `ptl_operation_log` (`resource`);
create index `ptl_operation_log_occurred_at_index` on `ptl_operation_log` (`occurred_at`);
create unique index `ptl_operation_log_event_id_unique` on `ptl_operation_log` (`event_id`);

create table `ptl_role_binding` (`role_binding_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `application_id` text not null, `role_id` text not null, `subject_type` text not null, `subject_id` text not null, `scope_type` text not null default 'tenant', `tenant_id` text not null default '', `organization_id` text null, `workspace_id` text null, `project_id` text null, `valid_from` datetime null, `valid_until` datetime null, `status` text not null default 'ACTIVE');
create index `ptl_role_binding_application_id_index` on `ptl_role_binding` (`application_id`);
create index `ptl_role_binding_role_id_index` on `ptl_role_binding` (`role_id`);
create index `ptl_role_binding_subject_id_index` on `ptl_role_binding` (`subject_id`);

create table `ptl_role` (`role_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `application_id` text not null, `tenant_id` text not null default '', `code` text not null, `name` text not null, `description` text null, `status` text not null default 'ACTIVE', `system` integer not null default false);
create index `ptl_role_application_id_index` on `ptl_role` (`application_id`);
create unique index `ptl_role_application_id_tenant_id_code_unique` on `ptl_role` (`application_id`, `tenant_id`, `code`);

create table `ptl_session` (`session_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `user_id` text not null, `session_hash` text not null, `issued_at` datetime not null, `expires_at` datetime not null, `revoked_at` datetime null, `auth_version` integer not null default 1, `csrf_hash` text null, `ip` text null, `user_agent` text null);
create index `ptl_session_user_id_index` on `ptl_session` (`user_id`);
create unique index `ptl_session_session_hash_unique` on `ptl_session` (`session_hash`);

create table `ptl_user` (`user_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `application_id` text not null, `username_normalized` text not null, `display_name` text not null, `email_normalized` text null, `status` text not null default 'ACTIVE', `locale` text not null default 'zh-CN', `timezone` text not null default 'UTC', `last_login_at` datetime null);
create index `ptl_user_application_id_index` on `ptl_user` (`application_id`);
create unique index `ptl_user_application_id_username_normalized_unique` on `ptl_user` (`application_id`, `username_normalized`);

create table `ptl_project` (`project_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `tenant_id` text not null, `workspace_id` text not null, `code` text not null, `name` text not null, `status` text not null default 'ACTIVE');
create index `ptl_project_tenant_id_index` on `ptl_project` (`tenant_id`);
create index `ptl_project_workspace_id_index` on `ptl_project` (`workspace_id`);
create unique index `ptl_project_tenant_id_workspace_id_code_unique` on `ptl_project` (`tenant_id`, `workspace_id`, `code`);

create table `cm_resource` (`resource_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `application_id` text not null, `realm` text not null, `code` text not null, `label_key` text not null, `scope_type` text not null, `owner_extension` text not null, `targets` json not null, `status` text not null default 'ACTIVE', `revision` text not null default 'initial');
create index `cm_resource_application_id_index` on `cm_resource` (`application_id`);
create index `cm_resource_realm_index` on `cm_resource` (`realm`);
create index `cm_resource_status_index` on `cm_resource` (`status`);
create unique index `cm_resource_application_id_realm_code_unique` on `cm_resource` (`application_id`, `realm`, `code`);

create table `cm_security_event` (`security_event_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `application_id` text not null, `realm` text not null, `type` text not null, `severity` text not null default 'INFO', `actor_id` text null, `detail_json` json null, `event_id` text not null, `occurred_at` datetime not null);
create unique index `cm_security_event_event_id_unique` on `cm_security_event` (`event_id`);

create table `cm_setting` (`setting_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `application_id` text not null, `realm` text not null, `scope_key` text not null, `key` text not null, `value_json` json null, `version` integer not null default 1, `updated_by` text not null default 'system');
create unique index `cm_setting_application_id_realm_scope_key_key_unique` on `cm_setting` (`application_id`, `realm`, `scope_key`, `key`);

create table `ptl_tenant_profile` (`tenant_profile_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `tenant_id` text not null, `display_name` text null, `avatar` text null, `description` text null, `contact_name` text null, `contact_email` text null, `locale` text null, `timezone` text null, `legal_name` text null, `registration_no` text null, `industry` text null, `address` text null, `metadata_json` json null);
create index `ptl_tenant_profile_tenant_id_index` on `ptl_tenant_profile` (`tenant_id`);
create unique index `ptl_tenant_profile_tenant_id_unique` on `ptl_tenant_profile` (`tenant_id`);

create table `ptl_tenant` (`tenant_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `application_id` text not null, `name` text not null, `code` text not null, `type` text not null default 'TEAM', `owner_membership_id` text null, `status` text not null default 'ACTIVE', `attributes_json` json null);
create index `ptl_tenant_application_id_index` on `ptl_tenant` (`application_id`);
create index `ptl_tenant_status_index` on `ptl_tenant` (`status`);
create unique index `ptl_tenant_application_id_code_unique` on `ptl_tenant` (`application_id`, `code`);

create table `ptl_workspace` (`workspace_id` text not null primary key, `created_at` datetime not null, `updated_at` datetime not null, `created_by` text not null default 'system', `updated_by` text not null default 'system', `tenant_id` text not null, `code` text not null, `name` text not null, `status` text not null default 'ACTIVE');
create index `ptl_workspace_tenant_id_index` on `ptl_workspace` (`tenant_id`);
create unique index `ptl_workspace_tenant_id_code_unique` on `ptl_workspace` (`tenant_id`, `code`);
