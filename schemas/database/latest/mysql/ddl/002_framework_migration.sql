create table if not exists `cm_extension_migration` (
  `extension_id` varchar(128) not null,
  `migration_id` varchar(128) not null,
  `dialect` varchar(16) not null,
  `checksum` varchar(128) not null,
  `status` varchar(16) not null,
  `applied_at` datetime(3) null,
  `error` text null,
  primary key (`extension_id`, `migration_id`, `dialect`)
) engine=InnoDB default charset=utf8mb4;
