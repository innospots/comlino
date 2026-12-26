-- Admin user classification and reserved realm scope on adm_user.
alter table `adm_user` add column `user_type` text not null default 'opt';
alter table `adm_user` add column `realm` text null;
create index `adm_user_user_type_index` on `adm_user` (`user_type`);
create index `adm_user_realm_index` on `adm_user` (`realm`);
