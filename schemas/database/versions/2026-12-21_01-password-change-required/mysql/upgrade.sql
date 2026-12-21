-- Track passwords that must be replaced before normal use (bootstrap defaults and admin resets).
alter table `adm_user` add column `password_change_required` tinyint(1) not null default 0;
alter table `ptl_user` add column `password_change_required` tinyint(1) not null default 0;
