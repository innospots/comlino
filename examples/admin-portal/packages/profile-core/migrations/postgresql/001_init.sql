-- Profile module: shared by portal and admin. Realm is not a column.
create table profile_preference (
  preference_id varchar(32) not null primary key,
  created_at timestamp not null,
  updated_at timestamp not null,
  created_by varchar(64) not null default 'system',
  updated_by varchar(64) not null default 'system',
  tenant_id varchar(32) not null,
  principal_id varchar(32) not null,
  display_name varchar(128) not null,
  locale varchar(32) not null,
  timezone varchar(64) not null
);
create index profile_preference_tenant_id_index on profile_preference (tenant_id);
create index profile_preference_principal_id_index on profile_preference (principal_id);
create unique index profile_preference_tenant_id_principal_id_unique on profile_preference (tenant_id, principal_id);

create table profile_contact (
  contact_id varchar(32) not null primary key,
  created_at timestamp not null,
  updated_at timestamp not null,
  created_by varchar(64) not null default 'system',
  updated_by varchar(64) not null default 'system',
  tenant_id varchar(32) not null,
  principal_id varchar(32) not null,
  email varchar(256) null,
  phone varchar(32) null,
  website varchar(256) null
);
create index profile_contact_tenant_id_index on profile_contact (tenant_id);
create index profile_contact_principal_id_index on profile_contact (principal_id);
create unique index profile_contact_tenant_id_principal_id_unique on profile_contact (tenant_id, principal_id);
