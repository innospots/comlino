-- Add phone binding fields, OTP storage and contact uniqueness.
alter table `adm_user` add column `phone_normalized` text null;
alter table `ptl_user` add column `phone_normalized` text null;

create table `cm_otp` (
  `otp_id` text not null primary key,
  `created_at` datetime not null,
  `updated_at` datetime not null,
  `application_id` text not null,
  `realm` text not null,
  `purpose` text not null,
  `channel` text not null,
  `target` text not null,
  `user_id` text null,
  `code_hash` text not null,
  `status` text not null default 'ACTIVE',
  `attempts` integer not null default 0,
  `expires_at` datetime not null,
  `consumed_at` datetime null
);
create index `cm_otp_application_id_realm_purpose_channel_target_status_index` on `cm_otp` (`application_id`, `realm`, `purpose`, `channel`, `target`, `status`);
create index `cm_otp_user_id_index` on `cm_otp` (`user_id`);
create index `cm_otp_code_hash_index` on `cm_otp` (`code_hash`);
create unique index `adm_user_application_id_email_normalized_unique` on `adm_user` (`application_id`, `email_normalized`);
create unique index `adm_user_application_id_phone_normalized_unique` on `adm_user` (`application_id`, `phone_normalized`);
create unique index `ptl_user_application_id_email_normalized_unique` on `ptl_user` (`application_id`, `email_normalized`);
create unique index `ptl_user_application_id_phone_normalized_unique` on `ptl_user` (`application_id`, `phone_normalized`);
