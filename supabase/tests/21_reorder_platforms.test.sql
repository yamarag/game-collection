-- supabase/tests/21_reorder_platforms.test.sql
-- 機種の並び順をまとめて書き換える関数：reorder_platforms
begin;
select plan(14);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.test'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@example.test');

-- A の機種 p1(1) p2(2) p3(3)、B の機種 q1(1) q2(2)
insert into public.platforms (id, owner_id, name, short_label, color, sort_order) values
  ('a0000001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'P1', 'P1', 'red', 1),
  ('a0000002-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'P2', 'P2', 'blue', 2),
  ('a0000003-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'P3', 'P3', 'gray', 3),
  ('b0000001-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Q1', 'Q1', 'red', 1),
  ('b0000002-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Q2', 'Q2', 'red', 2);

-- ===== 権限 =====
select function_privs_are('public', 'reorder_platforms', array['uuid[]'], 'anon', array[]::text[], 'anon は実行できない');
select function_privs_are('public', 'reorder_platforms', array['uuid[]'], 'authenticated', array['EXECUTE'], 'authenticated は実行できる');

-- ===== 利用者Aとして =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}';

select lives_ok(
  $$select public.reorder_platforms(array['a0000003-0000-0000-0000-000000000000','a0000001-0000-0000-0000-000000000000','a0000002-0000-0000-0000-000000000000']::uuid[])$$,
  '全部を渡すと並べ替えられる');
select results_eq(
  $$select name from public.platforms order by sort_order$$,
  $$values ('P3'), ('P1'), ('P2')$$,
  '渡した順になる');
select results_eq(
  $$select sort_order from public.platforms order by sort_order$$,
  $$values (1), (2), (3)$$,
  '1から振り直す');

select throws_ok(
  $$select public.reorder_platforms(array['a0000001-0000-0000-0000-000000000000','a0000002-0000-0000-0000-000000000000']::uuid[])$$,
  'P0002', null::text, '足りないと失敗');
select throws_ok(
  $$select public.reorder_platforms(array['a0000001-0000-0000-0000-000000000000','a0000002-0000-0000-0000-000000000000','a0000003-0000-0000-0000-000000000000','b0000001-0000-0000-0000-000000000000']::uuid[])$$,
  'P0002', null::text, '他人の ID を混ぜると失敗');
select throws_ok(
  $$select public.reorder_platforms(array['a0000001-0000-0000-0000-000000000000','a0000002-0000-0000-0000-000000000000','b0000001-0000-0000-0000-000000000000']::uuid[])$$,
  'P0002', null::text, '自分の1つを他人の ID に差し替えると失敗');
select throws_ok(
  $$select public.reorder_platforms(array['a0000001-0000-0000-0000-000000000000','a0000001-0000-0000-0000-000000000000','a0000002-0000-0000-0000-000000000000','a0000003-0000-0000-0000-000000000000']::uuid[])$$,
  'P0002', null::text, '重複は失敗');
select throws_ok(
  $$select public.reorder_platforms(array['a0000001-0000-0000-0000-000000000000',null,'a0000002-0000-0000-0000-000000000000','a0000003-0000-0000-0000-000000000000']::uuid[])$$,
  'P0002', null::text, 'null は失敗');
select throws_ok($$select public.reorder_platforms(null)$$, 'P0002', null::text, '配列が null なら失敗');
select results_eq(
  $$select name from public.platforms order by sort_order$$,
  $$values ('P3'), ('P1'), ('P2')$$,
  '失敗したときは順が変わらない');

-- ===== 利用者Bとして =====
set local request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}';
select lives_ok(
  $$select public.reorder_platforms(array['b0000002-0000-0000-0000-000000000000','b0000001-0000-0000-0000-000000000000']::uuid[])$$,
  'B は自分の機種だけで並べ替えられる');

reset role;
select results_eq(
  $$select name from public.platforms where owner_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' order by sort_order$$,
  $$values ('P3'), ('P1'), ('P2')$$,
  'B の並べ替えで A の順は変わらない');

select * from finish();
rollback;
