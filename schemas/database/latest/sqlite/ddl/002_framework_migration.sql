create table if not exists `cm_extension_migration` (
  `extension_id` text not null,
  `migration_id` text not null,
  `dialect` text not null,
  `checksum` text not null,
  `status` text not null,
  `applied_at` datetime null,
  `error` text null,
  primary key (`extension_id`, `migration_id`, `dialect`)
);
