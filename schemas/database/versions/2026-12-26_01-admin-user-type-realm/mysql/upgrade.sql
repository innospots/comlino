alter table `adm_user` add column `user_type` varchar(32) not null default 'opt';
alter table `adm_user` add column `realm` varchar(32) null;
create index `adm_user_user_type_index` on `adm_user` (`user_type`);
create index `adm_user_realm_index` on `adm_user` (`realm`);
