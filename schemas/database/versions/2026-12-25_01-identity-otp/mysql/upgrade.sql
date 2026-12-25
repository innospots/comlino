alter table `adm_user` add column `phone_normalized` varchar(64) null;
alter table `ptl_user` add column `phone_normalized` varchar(64) null;

create table `cm_otp` (
  `otp_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `application_id` varchar(64) not null,
  `realm` varchar(16) not null,
  `purpose` varchar(32) not null,
  `channel` varchar(16) not null,
  `target` varchar(256) not null,
  `user_id` varchar(32) null,
  `code_hash` varchar(128) not null,
  `status` varchar(16) not null default 'ACTIVE',
  `attempts` int not null default 0,
  `expires_at` datetime(3) not null,
  `consumed_at` datetime(3) null
) engine=InnoDB default charset=utf8mb4;
create index `cm_otp_application_id_realm_purpose_channel_target_status_index` on `cm_otp` (`application_id`, `realm`, `purpose`, `channel`, `target`, `status`);
create index `cm_otp_user_id_index` on `cm_otp` (`user_id`);
create index `cm_otp_code_hash_index` on `cm_otp` (`code_hash`);
create unique index `adm_user_application_id_email_normalized_unique` on `adm_user` (`application_id`, `email_normalized`);
create unique index `adm_user_application_id_phone_normalized_unique` on `adm_user` (`application_id`, `phone_normalized`);
create unique index `ptl_user_application_id_email_normalized_unique` on `ptl_user` (`application_id`, `email_normalized`);
create unique index `ptl_user_application_id_phone_normalized_unique` on `ptl_user` (`application_id`, `phone_normalized`);
