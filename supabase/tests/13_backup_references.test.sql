-- supabase/tests/13_backup_references.test.sql
-- バックアップの読み出しと戻しは、表の間の参照（外部キー）を relay/src/backup/tables.ts の REFERENCES で確かめる。
-- 外部キーを足したり変えたりしたら、ここで落ちる。REFERENCES とこの期待値を両方直す。
begin;
select plan(1);

select is(
  (select string_agg(format('%s.%s->%s.%s', c.relname, a.attname, p.relname, pa.attname), ', '
                     order by c.relname, a.attname)
     from pg_constraint k
     join pg_class c on c.oid = k.conrelid
     join pg_class p on p.oid = k.confrelid
     join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
     join pg_attribute pa on pa.attrelid = k.confrelid and pa.attnum = k.confkey[1]
    where k.contype = 'f'
      and cardinality(k.conkey) = 1
      and c.relnamespace = 'public'::regnamespace
      and p.relnamespace = 'public'::regnamespace),
  'console_models.platform_id->platforms.id, console_units.console_model_id->console_models.id, '
  'copies.edition_id->editions.id, editions.platform_id->platforms.id, editions.work_id->works.id, '
  'photos.console_unit_id->console_units.id, photos.copy_id->copies.id, wishlist_items.edition_id->editions.id',
  'public の表の間の外部キーが、バックアップの REFERENCES と同じ'
);

select * from finish();
rollback;
