-- One-time upgrade from the previous Console schema.

alter table cm_dictionary add column items text null;

start transaction;

update cm_dictionary
set items = coalesce((
  select json_arrayagg(json_object(
    'id', i.dictionary_item_id,
    'value', i.value,
    'labelKey', i.label_key,
    'labelI18n', cast(i.label_i18n as json),
    'sortOrder', i.sort_order,
    'status', i.status
  ))
  from cm_dictionary_item i
  where i.dictionary_id = cm_dictionary.dictionary_id
), '[]');

-- Removing a predicate must never turn a restricted grant into a broader grant.
delete from cm_permission_grant where effect = 'ALLOW' and data_policy_id is not null;
commit;

alter table cm_dictionary modify column items text not null;
