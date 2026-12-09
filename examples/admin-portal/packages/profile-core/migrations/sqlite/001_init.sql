-- Profile module: shared by portal and admin. Realm is not a column.
create table profile_preference (
  preference_id text not null primary key,
  created_at datetime not null,
  updated_at datetime not null,
  created_by text not null default 'system',
  updated_by text not null default 'system',
  tenant_id text not null,
  principal_id text not null,
  display_name text not null,
  locale text not null,
  timezone text not null
);
create index profile_preference_tenant_id_index on profile_preference (tenant_id);
create index profile_preference_principal_id_index on profile_preference (principal_id);
create unique index profile_preference_tenant_id_principal_id_unique on profile_preference (tenant_id, principal_id);

create table profile_contact (
  contact_id text not null primary key,
  created_at datetime not null,
  updated_at datetime not null,
  created_by text not null default 'system',
  updated_by text not null default 'system',
  tenant_id text not null,
  principal_id text not null,
  email text null,
  phone text null,
  website text null
);
create index profile_contact_tenant_id_index on profile_contact (tenant_id);
create index profile_contact_principal_id_index on profile_contact (principal_id);
create unique index profile_contact_tenant_id_principal_id_unique on profile_contact (tenant_id, principal_id);
