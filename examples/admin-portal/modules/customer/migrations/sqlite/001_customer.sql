-- Example extension migration. Keep the logical id identical in mysql/ and postgresql/.
create table if not exists crm_customer (
  id varchar(36) primary key,
  tenant_id varchar(36) not null,
  name varchar(128) not null,
  status varchar(32) not null default 'ACTIVE'
);
