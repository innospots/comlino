create table demo_mt_product (
  product_id varchar(32) not null primary key,
  created_at timestamp not null,
  updated_at timestamp not null,
  created_by varchar(64) not null default 'system',
  updated_by varchar(64) not null default 'system',
  tenant_id varchar(32) not null,
  name varchar(128) not null,
  description varchar(512) null,
  status varchar(16) not null default 'ACTIVE'
);
create index demo_mt_product_tenant_id_index on demo_mt_product (tenant_id);
