-- Profile module: shared by portal and admin. Realm is not a column.
create table profile_preference (
  preference_id varchar(32) not null primary key,
  created_at datetime(3) not null,
  updated_at datetime(3) not null,
  created_by varchar(64) not null default 'system',
  updated_by varchar(64) not null default 'system',
  tenant_id varchar(32) not null,
  principal_id varchar(32) not null,
  display_name varchar(128) not null,
  locale varchar(32) not null,
  timezone varchar(64) not null,
  index profile_preference_tenant_id_index (tenant_id),
  index profile_preference_principal_id_index (principal_id),
  unique key profile_preference_tenant_id_principal_id_unique (tenant_id, principal_id)
) engine=InnoDB default charset=utf8mb4;

create table profile_contact (
  contact_id varchar(32) not null primary key,
  created_at datetime(3) not null,
  updated_at datetime(3) not null,
  created_by varchar(64) not null default 'system',
  updated_by varchar(64) not null default 'system',
  tenant_id varchar(32) not null,
  principal_id varchar(32) not null,
  email varchar(256) null,
  phone varchar(32) null,
  website varchar(256) null,
  index profile_contact_tenant_id_index (tenant_id),
  index profile_contact_principal_id_index (principal_id),
  unique key profile_contact_tenant_id_principal_id_unique (tenant_id, principal_id)
) engine=InnoDB default charset=utf8mb4;
