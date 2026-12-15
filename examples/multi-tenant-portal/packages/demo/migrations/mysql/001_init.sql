create table demo_mt_product (
  product_id varchar(32) not null primary key,
  created_at datetime(3) not null,
  updated_at datetime(3) not null,
  created_by varchar(64) not null default 'system',
  updated_by varchar(64) not null default 'system',
  tenant_id varchar(32) not null,
  name varchar(128) not null,
  description varchar(512) null,
  status varchar(16) not null default 'ACTIVE',
  index demo_mt_product_tenant_id_index (tenant_id)
) engine=InnoDB default charset=utf8mb4;
