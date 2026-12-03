-- supabase/tests/12_all_tables.test.sql
-- public スキーマの全表に対する汎用の守り。新しい表で RLS や権限の整理を忘れたら、ここで落ちる。
begin;
select plan(6);

-- 1. 全表で行レベルセキュリティが有効
select is(
  (select coalesce(string_agg(c.relname, ', ' order by c.relname), '')
     from pg_class c
    where c.relnamespace = 'public'::regnamespace
      and c.relkind in ('r', 'p')
      and not c.relrowsecurity),
  '',
  'public の全表で行レベルセキュリティが有効'
);

-- 2. anon は全表で何の権限も持たない
select is(
  (select coalesce(string_agg(c.relname || ':' || p, ', ' order by c.relname, p), '')
     from pg_class c
    cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) as p
    where c.relnamespace = 'public'::regnamespace
      and c.relkind in ('r', 'p')
      and has_table_privilege('anon', c.oid, p)),
  '',
  'anon は public の全表で権限を持たない'
);

-- 3. authenticated は TRUNCATE・REFERENCES・TRIGGER を持たない
select is(
  (select coalesce(string_agg(c.relname || ':' || p, ', ' order by c.relname, p), '')
     from pg_class c
    cross join unnest(array['TRUNCATE','REFERENCES','TRIGGER']) as p
    where c.relnamespace = 'public'::regnamespace
      and c.relkind in ('r', 'p')
      and has_table_privilege('authenticated', c.oid, p)),
  '',
  'authenticated は public の全表で TRUNCATE・REFERENCES・TRIGGER を持たない'
);

-- 4. これから作る表・シーケンスも、既定では anon と authenticated に何も付かない
create table public.__default_acl_probe (id int);
create sequence public.__default_acl_probe_seq;
select is(
  (select coalesce(string_agg(r || ':' || p, ', ' order by r, p), '')
     from unnest(array['anon','authenticated']) as r
    cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) as p
    where has_table_privilege(r, 'public.__default_acl_probe', p)),
  '',
  '新しい表には、anon と authenticated の権限が既定では付かない'
);
select is(
  (select coalesce(string_agg(r || ':' || p, ', ' order by r, p), '')
     from unnest(array['anon','authenticated']) as r
    cross join unnest(array['USAGE','SELECT','UPDATE']) as p
    where has_sequence_privilege(r, 'public.__default_acl_probe_seq', p)),
  '',
  '新しいシーケンスには、anon と authenticated の権限が既定では付かない'
);

-- 5. anon は public の関数を1つも実行できない
select is(
  (select coalesce(string_agg(p.proname, ', ' order by p.proname), '')
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and has_function_privilege('anon', p.oid, 'EXECUTE')),
  '',
  'anon は public の関数を実行できない'
);

select * from finish();
rollback;
