-- Comlino default console schema
-- dialect: mysql
-- 由 scripts/generate-db-schema.mjs 从当前 ORM 实体生成，请勿手工编辑。

create table `adm_api_key` (
  `api_key_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `user_id` varchar(32) not null,
  `name` varchar(128) not null,
  `key_hash` varchar(128) not null,
  `prefix` varchar(16) not null,
  `expires_at` datetime(3) null,
  `last_used_at` datetime(3) null,
  `revoked_at` datetime(3) null
) engine=InnoDB default charset=utf8mb4;
create table `adm_credential` (
  `credential_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `application_id` varchar(64) not null,
  `user_id` varchar(32) not null,
  `type` varchar(32) not null default 'password',
  `identifier` varchar(256) not null,
  `secret_hash` varchar(512) not null,
  `status` varchar(16) not null default 'ACTIVE',
  `expires_at` datetime(3) null,
  `last_used_at` datetime(3) null
) engine=InnoDB default charset=utf8mb4;
create table `adm_login_log` (
  `login_log_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `application_id` varchar(128) not null,
  `event_id` varchar(256) not null,
  `user_id` varchar(32) null,
  `username` varchar(128) null,
  `success` tinyint(1) not null,
  `code` varchar(64) not null,
  `ip` varchar(64) null,
  `user_agent` varchar(256) null,
  `occurred_at` datetime(3) not null
) engine=InnoDB default charset=utf8mb4;
create table `adm_navigation` (
  `navigation_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `application_id` varchar(128) not null,
  `parent_id` varchar(32) null,
  `code` varchar(128) not null,
  `label_key` varchar(128) not null,
  `label_override` varchar(128) null,
  `icon` varchar(64) null,
  `path` varchar(256) null,
  `page_id` varchar(128) null,
  `resource_key` varchar(256) null,
  `sort_order` int not null default 0,
  `enabled` tinyint(1) not null default 1,
  `system` tinyint(1) not null default 1
) engine=InnoDB default charset=utf8mb4;
create table `adm_operation_log` (
  `operation_log_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `application_id` varchar(128) not null,
  `event_id` varchar(256) not null,
  `actor_id` varchar(32) not null,
  `actor_kind` varchar(16) not null,
  `action` varchar(64) not null,
  `resource` varchar(256) not null,
  `target_id` varchar(128) null,
  `scope_key` varchar(128) not null,
  `tenant_id` varchar(32) not null default '',
  `result_code` varchar(64) not null,
  `success` tinyint(1) not null,
  `request_id` varchar(128) null,
  `trace_id` varchar(128) null,
  `duration_ms` int null,
  `detail_json` json null,
  `occurred_at` datetime(3) not null
) engine=InnoDB default charset=utf8mb4;
create table `adm_role` (
  `role_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `application_id` varchar(128) not null,
  `tenant_id` varchar(32) not null default '',
  `code` varchar(64) not null,
  `name` varchar(128) not null,
  `description` varchar(512) null,
  `status` varchar(16) not null default 'ACTIVE',
  `system` tinyint(1) not null default 0
) engine=InnoDB default charset=utf8mb4;
create table `adm_role_binding` (
  `role_binding_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `application_id` varchar(128) not null,
  `role_id` varchar(32) not null,
  `subject_type` varchar(16) not null,
  `subject_id` varchar(32) not null,
  `scope_type` varchar(16) not null default 'tenant',
  `tenant_id` varchar(32) not null default '',
  `organization_id` varchar(32) null,
  `workspace_id` varchar(32) null,
  `project_id` varchar(32) null,
  `valid_from` datetime(3) null,
  `valid_until` datetime(3) null,
  `status` varchar(16) not null default 'ACTIVE'
) engine=InnoDB default charset=utf8mb4;
create table `adm_session` (
  `session_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `user_id` varchar(32) not null,
  `session_hash` varchar(128) not null,
  `issued_at` datetime(3) not null,
  `expires_at` datetime(3) not null,
  `revoked_at` datetime(3) null,
  `auth_version` int not null default 1,
  `csrf_hash` varchar(128) null,
  `ip` varchar(64) null,
  `user_agent` varchar(256) null
) engine=InnoDB default charset=utf8mb4;
create table `adm_user` (
  `user_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `application_id` varchar(128) not null,
  `username_normalized` varchar(128) not null,
  `display_name` varchar(128) not null,
  `email_normalized` varchar(256) null,
  `status` varchar(16) not null default 'ACTIVE',
  `locale` varchar(16) not null default 'zh-CN',
  `timezone` varchar(64) not null default 'UTC',
  `last_login_at` datetime(3) null
) engine=InnoDB default charset=utf8mb4;
create table `cm_data_policy` (
  `data_policy_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `application_id` varchar(64) not null,
  `realm` varchar(16) not null,
  `tenant_id` varchar(32) not null default '',
  `resource_key` varchar(256) not null,
  `kind` varchar(32) not null default 'CUSTOM',
  `expression_json` json null,
  `field_policy_json` json null,
  `version` int not null default 1,
  `status` varchar(16) not null default 'ACTIVE'
) engine=InnoDB default charset=utf8mb4;
create table `cm_dictionary` (
  `dictionary_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `application_id` varchar(64) not null,
  `scope_key` varchar(128) not null default 'app',
  `namespace` varchar(64) not null,
  `code` varchar(64) not null,
  `label_key` varchar(128) not null,
  `status` varchar(16) not null default 'ACTIVE',
  `system` tinyint(1) not null default 1
) engine=InnoDB default charset=utf8mb4;
create table `cm_dictionary_item` (
  `dictionary_item_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `dictionary_id` varchar(32) not null,
  `value` varchar(128) not null,
  `label_key` varchar(256) null,
  `label_i18n` json not null,
  `sort_order` int not null default 0,
  `status` varchar(16) not null default 'ACTIVE'
) engine=InnoDB default charset=utf8mb4;
create table `cm_file` (
  `file_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `application_id` varchar(64) not null,
  `realm` varchar(16) not null,
  `scope_key` varchar(128) not null,
  `tenant_id` varchar(32) not null default '',
  `owner_id` varchar(32) not null,
  `object_key` varchar(512) not null,
  `name` varchar(256) not null,
  `mime` varchar(128) not null default 'application/octet-stream',
  `size` bigint not null default 0,
  `digest` varchar(128) not null,
  `status` varchar(16) not null default 'ACTIVE'
) engine=InnoDB default charset=utf8mb4;
create table `cm_permission_grant` (
  `grant_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `application_id` varchar(64) not null,
  `realm` varchar(16) not null,
  `role_id` varchar(32) not null,
  `resource_key` varchar(256) not null,
  `effect` varchar(8) not null default 'ALLOW',
  `data_policy_id` varchar(32) null,
  `field_policy_id` varchar(32) null,
  `field_policy` json null
) engine=InnoDB default charset=utf8mb4;
create table `cm_resource` (
  `resource_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `application_id` varchar(64) not null,
  `realm` varchar(16) not null,
  `code` varchar(256) not null,
  `label_key` varchar(256) not null,
  `scope_type` varchar(16) not null,
  `owner_extension` varchar(128) not null,
  `targets` json not null,
  `status` varchar(16) not null default 'ACTIVE',
  `revision` varchar(64) not null default 'initial'
) engine=InnoDB default charset=utf8mb4;
create table `cm_security_event` (
  `security_event_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `application_id` varchar(64) not null,
  `realm` varchar(16) not null,
  `type` varchar(64) not null,
  `severity` varchar(16) not null default 'INFO',
  `actor_id` varchar(256) null,
  `detail_json` json null,
  `event_id` varchar(256) not null,
  `occurred_at` datetime(3) not null
) engine=InnoDB default charset=utf8mb4;
create table `cm_setting` (
  `setting_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `application_id` varchar(64) not null,
  `realm` varchar(16) not null,
  `scope_key` varchar(128) not null,
  `key` varchar(128) not null,
  `value_json` json null,
  `version` int not null default 1,
  `updated_by` varchar(64) not null default 'system'
) engine=InnoDB default charset=utf8mb4;
create table `ptl_api_key` (
  `api_key_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `user_id` varchar(32) not null,
  `name` varchar(128) not null,
  `key_hash` varchar(128) not null,
  `prefix` varchar(16) not null,
  `expires_at` datetime(3) null,
  `last_used_at` datetime(3) null,
  `revoked_at` datetime(3) null
) engine=InnoDB default charset=utf8mb4;
create table `ptl_credential` (
  `credential_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `application_id` varchar(64) not null,
  `user_id` varchar(32) not null,
  `type` varchar(32) not null default 'password',
  `identifier` varchar(256) not null,
  `secret_hash` varchar(512) not null,
  `status` varchar(16) not null default 'ACTIVE',
  `expires_at` datetime(3) null,
  `last_used_at` datetime(3) null
) engine=InnoDB default charset=utf8mb4;
create table `ptl_invitation` (
  `invitation_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `tenant_id` varchar(32) not null,
  `token_hash` varchar(128) not null,
  `invited_identity` varchar(256) not null,
  `role_template_ref` varchar(64) null,
  `expires_at` datetime(3) not null,
  `consumed_at` datetime(3) null,
  `invited_by` varchar(32) null,
  `status` varchar(16) not null default 'PENDING'
) engine=InnoDB default charset=utf8mb4;
create table `ptl_login_log` (
  `login_log_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `application_id` varchar(128) not null,
  `event_id` varchar(256) not null,
  `user_id` varchar(32) null,
  `username` varchar(128) null,
  `success` tinyint(1) not null,
  `code` varchar(64) not null,
  `ip` varchar(64) null,
  `user_agent` varchar(256) null,
  `occurred_at` datetime(3) not null
) engine=InnoDB default charset=utf8mb4;
create table `ptl_membership` (
  `membership_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `tenant_id` varchar(32) not null,
  `user_id` varchar(32) not null,
  `status` varchar(16) not null default 'ACTIVE',
  `joined_at` datetime(3) not null,
  `invited_by` varchar(32) null
) engine=InnoDB default charset=utf8mb4;
create table `ptl_navigation` (
  `navigation_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `application_id` varchar(128) not null,
  `parent_id` varchar(32) null,
  `code` varchar(128) not null,
  `label_key` varchar(128) not null,
  `label_override` varchar(128) null,
  `icon` varchar(64) null,
  `path` varchar(256) null,
  `page_id` varchar(128) null,
  `resource_key` varchar(256) null,
  `sort_order` int not null default 0,
  `enabled` tinyint(1) not null default 1,
  `system` tinyint(1) not null default 1
) engine=InnoDB default charset=utf8mb4;
create table `ptl_operation_log` (
  `operation_log_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `application_id` varchar(128) not null,
  `event_id` varchar(256) not null,
  `actor_id` varchar(32) not null,
  `actor_kind` varchar(16) not null,
  `action` varchar(64) not null,
  `resource` varchar(256) not null,
  `target_id` varchar(128) null,
  `scope_key` varchar(128) not null,
  `tenant_id` varchar(32) not null default '',
  `result_code` varchar(64) not null,
  `success` tinyint(1) not null,
  `request_id` varchar(128) null,
  `trace_id` varchar(128) null,
  `duration_ms` int null,
  `detail_json` json null,
  `occurred_at` datetime(3) not null
) engine=InnoDB default charset=utf8mb4;
create table `ptl_org_member` (
  `organization_member_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `tenant_id` varchar(32) not null,
  `organization_id` varchar(32) not null,
  `user_id` varchar(32) not null,
  `status` varchar(16) not null default 'ACTIVE'
) engine=InnoDB default charset=utf8mb4;
create table `ptl_organization` (
  `organization_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `tenant_id` varchar(32) not null,
  `parent_id` varchar(32) null,
  `code` varchar(64) not null,
  `name` varchar(128) not null,
  `status` varchar(16) not null default 'ACTIVE'
) engine=InnoDB default charset=utf8mb4;
create table `ptl_project` (
  `project_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `tenant_id` varchar(32) not null,
  `workspace_id` varchar(32) not null,
  `code` varchar(64) not null,
  `name` varchar(128) not null,
  `status` varchar(16) not null default 'ACTIVE'
) engine=InnoDB default charset=utf8mb4;
create table `ptl_role` (
  `role_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `application_id` varchar(128) not null,
  `tenant_id` varchar(32) not null default '',
  `code` varchar(64) not null,
  `name` varchar(128) not null,
  `description` varchar(512) null,
  `status` varchar(16) not null default 'ACTIVE',
  `system` tinyint(1) not null default 0
) engine=InnoDB default charset=utf8mb4;
create table `ptl_role_binding` (
  `role_binding_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `application_id` varchar(128) not null,
  `role_id` varchar(32) not null,
  `subject_type` varchar(16) not null,
  `subject_id` varchar(32) not null,
  `scope_type` varchar(16) not null default 'tenant',
  `tenant_id` varchar(32) not null default '',
  `organization_id` varchar(32) null,
  `workspace_id` varchar(32) null,
  `project_id` varchar(32) null,
  `valid_from` datetime(3) null,
  `valid_until` datetime(3) null,
  `status` varchar(16) not null default 'ACTIVE'
) engine=InnoDB default charset=utf8mb4;
create table `ptl_session` (
  `session_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `user_id` varchar(32) not null,
  `session_hash` varchar(128) not null,
  `issued_at` datetime(3) not null,
  `expires_at` datetime(3) not null,
  `revoked_at` datetime(3) null,
  `auth_version` int not null default 1,
  `csrf_hash` varchar(128) null,
  `ip` varchar(64) null,
  `user_agent` varchar(256) null
) engine=InnoDB default charset=utf8mb4;
create table `ptl_tenant` (
  `tenant_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `application_id` varchar(128) not null,
  `name` varchar(128) not null,
  `code` varchar(64) not null,
  `type` varchar(16) not null default 'TEAM',
  `owner_membership_id` varchar(32) null,
  `status` varchar(16) not null default 'ACTIVE',
  `attributes_json` json null
) engine=InnoDB default charset=utf8mb4;
create table `ptl_tenant_profile` (
  `tenant_profile_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `tenant_id` varchar(32) not null,
  `display_name` varchar(128) null,
  `avatar` varchar(512) null,
  `description` varchar(1024) null,
  `contact_name` varchar(128) null,
  `contact_email` varchar(256) null,
  `locale` varchar(16) null,
  `timezone` varchar(64) null,
  `legal_name` varchar(256) null,
  `registration_no` varchar(128) null,
  `industry` varchar(128) null,
  `address` varchar(512) null,
  `metadata_json` json null
) engine=InnoDB default charset=utf8mb4;
create table `ptl_user` (
  `user_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `application_id` varchar(128) not null,
  `username_normalized` varchar(128) not null,
  `display_name` varchar(128) not null,
  `email_normalized` varchar(256) null,
  `status` varchar(16) not null default 'ACTIVE',
  `locale` varchar(16) not null default 'zh-CN',
  `timezone` varchar(64) not null default 'UTC',
  `last_login_at` datetime(3) null
) engine=InnoDB default charset=utf8mb4;
create table `ptl_workspace` (
  `workspace_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `created_by` varchar(128) not null default 'system',
  `updated_by` varchar(128) not null default 'system',
  `tenant_id` varchar(32) not null,
  `code` varchar(64) not null,
  `name` varchar(128) not null,
  `status` varchar(16) not null default 'ACTIVE'
) engine=InnoDB default charset=utf8mb4;

create index `adm_api_key_user_id_index` on `adm_api_key` (`user_id`);
create unique index `adm_api_key_key_hash_unique` on `adm_api_key` (`key_hash`);
create index `adm_credential_user_id_index` on `adm_credential` (`user_id`);
create unique index `adm_credential_application_id_type_identifier_unique` on `adm_credential` (`application_id`, `type`, `identifier`);
create index `adm_login_log_application_id_index` on `adm_login_log` (`application_id`);
create index `adm_login_log_occurred_at_index` on `adm_login_log` (`occurred_at`);
create unique index `adm_login_log_event_id_unique` on `adm_login_log` (`event_id`);
create index `adm_navigation_application_id_index` on `adm_navigation` (`application_id`);
create index `adm_navigation_resource_key_index` on `adm_navigation` (`resource_key`);
create unique index `adm_navigation_application_id_code_unique` on `adm_navigation` (`application_id`, `code`);
create index `adm_operation_log_application_id_index` on `adm_operation_log` (`application_id`);
create index `adm_operation_log_resource_index` on `adm_operation_log` (`resource`);
create index `adm_operation_log_occurred_at_index` on `adm_operation_log` (`occurred_at`);
create unique index `adm_operation_log_event_id_unique` on `adm_operation_log` (`event_id`);
create index `adm_role_application_id_index` on `adm_role` (`application_id`);
create unique index `adm_role_application_id_tenant_id_code_unique` on `adm_role` (`application_id`, `tenant_id`, `code`);
create index `adm_role_binding_application_id_index` on `adm_role_binding` (`application_id`);
create index `adm_role_binding_role_id_index` on `adm_role_binding` (`role_id`);
create index `adm_role_binding_subject_id_index` on `adm_role_binding` (`subject_id`);
create index `adm_session_user_id_index` on `adm_session` (`user_id`);
create unique index `adm_session_session_hash_unique` on `adm_session` (`session_hash`);
create index `adm_user_application_id_index` on `adm_user` (`application_id`);
create unique index `adm_user_application_id_username_normalized_unique` on `adm_user` (`application_id`, `username_normalized`);
create index `cm_data_policy_application_id_index` on `cm_data_policy` (`application_id`);
create unique index `cm_data_policy_application_id_realm_resource_key_kind_t_5db7fc23` on `cm_data_policy` (`application_id`, `realm`, `resource_key`, `kind`, `tenant_id`);
create unique index `cm_dictionary_application_id_scope_key_namespace_code_unique` on `cm_dictionary` (`application_id`, `scope_key`, `namespace`, `code`);
create unique index `cm_dictionary_item_dictionary_id_value_unique` on `cm_dictionary_item` (`dictionary_id`, `value`);
create index `cm_file_application_id_index` on `cm_file` (`application_id`);
create index `cm_file_scope_key_index` on `cm_file` (`scope_key`);
create unique index `cm_file_object_key_unique` on `cm_file` (`object_key`);
create index `cm_permission_grant_application_id_index` on `cm_permission_grant` (`application_id`);
create index `cm_permission_grant_role_id_index` on `cm_permission_grant` (`role_id`);
create unique index `cm_permission_grant_application_id_realm_role_id_resour_315e6e5a` on `cm_permission_grant` (`application_id`, `realm`, `role_id`, `resource_key`);
create index `cm_resource_application_id_index` on `cm_resource` (`application_id`);
create index `cm_resource_realm_index` on `cm_resource` (`realm`);
create index `cm_resource_status_index` on `cm_resource` (`status`);
create unique index `cm_resource_application_id_realm_code_unique` on `cm_resource` (`application_id`, `realm`, `code`);
create unique index `cm_security_event_event_id_unique` on `cm_security_event` (`event_id`);
create unique index `cm_setting_application_id_realm_scope_key_key_unique` on `cm_setting` (`application_id`, `realm`, `scope_key`, `key`);
create index `ptl_api_key_user_id_index` on `ptl_api_key` (`user_id`);
create unique index `ptl_api_key_key_hash_unique` on `ptl_api_key` (`key_hash`);
create index `ptl_credential_user_id_index` on `ptl_credential` (`user_id`);
create unique index `ptl_credential_application_id_type_identifier_unique` on `ptl_credential` (`application_id`, `type`, `identifier`);
create index `ptl_invitation_tenant_id_index` on `ptl_invitation` (`tenant_id`);
create unique index `ptl_invitation_token_hash_unique` on `ptl_invitation` (`token_hash`);
create index `ptl_login_log_application_id_index` on `ptl_login_log` (`application_id`);
create index `ptl_login_log_occurred_at_index` on `ptl_login_log` (`occurred_at`);
create unique index `ptl_login_log_event_id_unique` on `ptl_login_log` (`event_id`);
create index `ptl_membership_tenant_id_index` on `ptl_membership` (`tenant_id`);
create index `ptl_membership_user_id_index` on `ptl_membership` (`user_id`);
create unique index `ptl_membership_tenant_id_user_id_unique` on `ptl_membership` (`tenant_id`, `user_id`);
create index `ptl_navigation_application_id_index` on `ptl_navigation` (`application_id`);
create index `ptl_navigation_resource_key_index` on `ptl_navigation` (`resource_key`);
create unique index `ptl_navigation_application_id_code_unique` on `ptl_navigation` (`application_id`, `code`);
create index `ptl_operation_log_application_id_index` on `ptl_operation_log` (`application_id`);
create index `ptl_operation_log_resource_index` on `ptl_operation_log` (`resource`);
create index `ptl_operation_log_occurred_at_index` on `ptl_operation_log` (`occurred_at`);
create unique index `ptl_operation_log_event_id_unique` on `ptl_operation_log` (`event_id`);
create unique index `ptl_org_member_organization_id_user_id_unique` on `ptl_org_member` (`organization_id`, `user_id`);
create index `ptl_organization_tenant_id_index` on `ptl_organization` (`tenant_id`);
create unique index `ptl_organization_tenant_id_parent_id_code_unique` on `ptl_organization` (`tenant_id`, `parent_id`, `code`);
create index `ptl_project_tenant_id_index` on `ptl_project` (`tenant_id`);
create index `ptl_project_workspace_id_index` on `ptl_project` (`workspace_id`);
create unique index `ptl_project_tenant_id_workspace_id_code_unique` on `ptl_project` (`tenant_id`, `workspace_id`, `code`);
create index `ptl_role_application_id_index` on `ptl_role` (`application_id`);
create unique index `ptl_role_application_id_tenant_id_code_unique` on `ptl_role` (`application_id`, `tenant_id`, `code`);
create index `ptl_role_binding_application_id_index` on `ptl_role_binding` (`application_id`);
create index `ptl_role_binding_role_id_index` on `ptl_role_binding` (`role_id`);
create index `ptl_role_binding_subject_id_index` on `ptl_role_binding` (`subject_id`);
create index `ptl_session_user_id_index` on `ptl_session` (`user_id`);
create unique index `ptl_session_session_hash_unique` on `ptl_session` (`session_hash`);
create index `ptl_tenant_application_id_index` on `ptl_tenant` (`application_id`);
create index `ptl_tenant_status_index` on `ptl_tenant` (`status`);
create unique index `ptl_tenant_application_id_code_unique` on `ptl_tenant` (`application_id`, `code`);
create index `ptl_tenant_profile_tenant_id_index` on `ptl_tenant_profile` (`tenant_id`);
create unique index `ptl_tenant_profile_tenant_id_unique` on `ptl_tenant_profile` (`tenant_id`);
create index `ptl_user_application_id_index` on `ptl_user` (`application_id`);
create unique index `ptl_user_application_id_username_normalized_unique` on `ptl_user` (`application_id`, `username_normalized`);
create index `ptl_workspace_tenant_id_index` on `ptl_workspace` (`tenant_id`);
create unique index `ptl_workspace_tenant_id_code_unique` on `ptl_workspace` (`tenant_id`, `code`);
