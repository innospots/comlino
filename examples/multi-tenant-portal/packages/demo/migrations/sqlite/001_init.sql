create table demo_mt_product (
  product_id text not null primary key,
  created_at datetime not null,
  updated_at datetime not null,
  created_by text not null default 'system',
  updated_by text not null default 'system',
  tenant_id text not null,
  name text not null,
  description text null,
  status text not null default 'ACTIVE'
);
create index demo_mt_product_tenant_id_index on demo_mt_product (tenant_id);
