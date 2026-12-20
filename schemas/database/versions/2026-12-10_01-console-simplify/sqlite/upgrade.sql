-- One-time upgrade from the previous Console schema.
begin;
alter table cm_dictionary add column items text not null default '[]';

update cm_dictionary
set items = coalesce((
  select json_group_array(json_object(
    'id', i.dictionary_item_id,
    'value', i.value,
    'labelKey', i.label_key,
    'labelI18n', json(i.label_i18n),
    'sortOrder', i.sort_order,
    'status', i.status
  ))
  from cm_dictionary_item i
  where i.dictionary_id = cm_dictionary.dictionary_id
), '[]');

-- Removing a predicate must never turn a restricted grant into a broader grant.
delete from cm_permission_grant where effect = 'ALLOW' and data_policy_id is not null;
commit;
