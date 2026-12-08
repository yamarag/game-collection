-- supabase/tests/23_image_editing_functions.test.sql
-- 詳細画面からの書き換え：update_copy / update_console_unit / update_edition
begin;
select plan(40);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.test'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@example.test');

-- 機種の並び順：Switch(1) が先、PS5(2) が後
insert into public.platforms (id, owner_id, name, short_label, color, sort_order) values
  ('a0000001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Switch', 'NSW', 'red', 1),
  ('a0000002-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'PS5', 'PS5', 'blue', 2),
  ('b0000001-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Switch', 'NSW', 'red', 1);

-- ===== 1本・1台の材料 =====
insert into public.works (id, owner_id, title) values
  ('a1000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'WC'),
  ('b1000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'WB');
insert into public.editions (id, owner_id, work_id, platform_id) values
  ('a1e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000'),
  ('b1e10000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b1000000-0000-0000-0000-000000000000', 'b0000001-0000-0000-0000-000000000000');
-- C1：写真3枚、C2：写真1枚（C1 とは別の1本）、C3：写真2枚、C4：写真5枚、C5：写真4枚、CB：Bの1本
insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual, memo) values
  ('a1c10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1e10000-0000-0000-0000-000000000000', 'package', 3, true, true, 'old'),
  ('a1c20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1e10000-0000-0000-0000-000000000000', 'package', 3, true, true, ''),
  ('a1c30000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1e10000-0000-0000-0000-000000000000', 'package', 3, true, true, ''),
  ('a1c40000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1e10000-0000-0000-0000-000000000000', 'package', 3, true, true, ''),
  ('a1c50000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1e10000-0000-0000-0000-000000000000', 'package', 3, true, true, 'keep'),
  ('b1c10000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b1e10000-0000-0000-0000-000000000000', 'package', 3, true, true, '');
insert into public.photos (id, owner_id, copy_id, image_key, created_at) values
  ('a1f10001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c10000-0000-0000-0000-000000000000', 'c1-1', now() - interval '3 second'),
  ('a1f10002-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c10000-0000-0000-0000-000000000000', 'c1-2', now() - interval '2 second'),
  ('a1f10003-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c10000-0000-0000-0000-000000000000', 'c1-3', now() - interval '1 second'),
  ('a1f20001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c20000-0000-0000-0000-000000000000', 'c2-1', now()),
  ('a1f30001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c30000-0000-0000-0000-000000000000', 'c3-1', now()),
  ('a1f30002-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c30000-0000-0000-0000-000000000000', 'c3-2', now()),
  ('a1f40001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c40000-0000-0000-0000-000000000000', 'c4-1', now() - interval '5 second'),
  ('a1f40002-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c40000-0000-0000-0000-000000000000', 'c4-2', now() - interval '4 second'),
  ('a1f40003-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c40000-0000-0000-0000-000000000000', 'c4-3', now() - interval '3 second'),
  ('a1f40004-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c40000-0000-0000-0000-000000000000', 'c4-4', now() - interval '2 second'),
  ('a1f40005-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c40000-0000-0000-0000-000000000000', 'c4-5', now() - interval '1 second'),
  ('a1f50001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c50000-0000-0000-0000-000000000000', 'c5-1', now() - interval '4 second'),
  ('a1f50002-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c50000-0000-0000-0000-000000000000', 'c5-2', now() - interval '3 second'),
  ('a1f50003-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c50000-0000-0000-0000-000000000000', 'c5-3', now() - interval '2 second'),
  ('a1f50004-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1c50000-0000-0000-0000-000000000000', 'c5-4', now() - interval '1 second');

insert into public.console_models (id, owner_id, platform_id) values
  ('a1b00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000001-0000-0000-0000-000000000000');
insert into public.console_units (id, owner_id, console_model_id, condition, has_box, has_manual, has_accessories, memo) values
  ('a1d10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1b00000-0000-0000-0000-000000000000', 3, true, true, true, 'old');
insert into public.photos (id, owner_id, console_unit_id, image_key, created_at) values
  ('a1f60001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1d10000-0000-0000-0000-000000000000', 'u1-1', now() - interval '2 second'),
  ('a1f60002-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1d10000-0000-0000-0000-000000000000', 'u1-2', now() - interval '1 second');

-- ===== 版・代表画像の材料：作品 s1〜s11 =====
-- 作品 s1〜s9：版 E1（Switch）・E2（PS5）。作品の代表画像 / E1 の画像 / E2 の画像
--   s1 i1/i1/i2  s2 i1/i1/i2  s3 i1/i1/i2  s4 i1/i1/なし  s5 i1/i1/i2
--   s6 i1/i1/i2  s7 なし/なし/なし  s8 なし/なし/なし  s9 i2/i1/i2
-- 作品 s10：版 E0（Switch・x、代表）、O1（PS5・o1、先に作成）、O2（Switch・o2、後に作成）。機種の並び順と作成順が食い違う
-- 作品 s11：版 E1（Switch・y、代表）だけ
insert into public.works (id, owner_id, title, cover_image_key) values
  ('d1000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 's1', 'i1'),
  ('d2000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 's2', 'i1'),
  ('d3000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 's3', 'i1'),
  ('d4000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 's4', 'i1'),
  ('d5000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 's5', 'i1'),
  ('d6000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 's6', 'i1'),
  ('d7000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 's7', null),
  ('d8000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 's8', null),
  ('d9000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 's9', 'i2'),
  ('da000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 's10', 'x'),
  ('db000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 's11', 'y');

insert into public.editions (id, owner_id, work_id, platform_id, image_key, created_at) values
  ('d1e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd1000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'i1', now() + interval '0 second'),
  ('d1e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd1000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'i2', now() + interval '1 second'),
  ('d2e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd2000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'i1', now() + interval '0 second'),
  ('d2e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd2000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'i2', now() + interval '1 second'),
  ('d3e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd3000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'i1', now() + interval '0 second'),
  ('d3e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd3000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'i2', now() + interval '1 second'),
  ('d4e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd4000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'i1', now() + interval '0 second'),
  ('d4e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd4000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', null, now() + interval '1 second'),
  ('d5e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd5000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'i1', now() + interval '0 second'),
  ('d5e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd5000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'i2', now() + interval '1 second'),
  ('d6e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd6000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'i1', now() + interval '0 second'),
  ('d6e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd6000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'i2', now() + interval '1 second'),
  ('d7e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd7000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', null, now() + interval '0 second'),
  ('d7e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd7000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', null, now() + interval '1 second'),
  ('d8e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd8000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', null, now() + interval '0 second'),
  ('d8e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd8000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', null, now() + interval '1 second'),
  ('d9e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd9000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'i1', now() + interval '0 second'),
  ('d9e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd9000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'i2', now() + interval '1 second'),
  ('dae00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'da000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'x', now() + interval '2 second'),
  ('dae10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'da000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'o1', now() - interval '10 second'),
  ('dae20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'da000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'o2', now() - interval '5 second'),
  ('dbe10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'db000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'y', now());

-- ===== Bの材料：版・作品の画像、台と写真 =====
update public.editions set image_key = 'b-edition-img' where id = 'b1e10000-0000-0000-0000-000000000000';
update public.works set cover_image_key = 'b-cover' where id = 'b1000000-0000-0000-0000-000000000000';
insert into public.console_models (id, owner_id, platform_id) values
  ('b1b00000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000001-0000-0000-0000-000000000000');
insert into public.console_units (id, owner_id, console_model_id, condition, has_box, has_manual, has_accessories, memo) values
  ('b1d10000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b1b00000-0000-0000-0000-000000000000', 2, true, true, true, 'b-unit');
insert into public.photos (id, owner_id, console_unit_id, image_key) values
  ('b1f60001-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b1d10000-0000-0000-0000-000000000000', 'bu-1');

-- ===== 権限 =====
select function_privs_are('public', f.n, f.args, 'anon', array[]::text[], 'anon は実行できない: ' || f.n)
  from (values
    ('update_copy', array['uuid','text','smallint','boolean','boolean','text','uuid[]','text[]']),
    ('update_console_unit', array['uuid','smallint','boolean','boolean','boolean','text','uuid[]','text[]']),
    ('update_edition', array['uuid','uuid','text','text','boolean','text','boolean'])
  ) as f(n, args);
select function_privs_are('public', f.n, f.args, 'authenticated', array['EXECUTE'], 'authenticated は実行できる: ' || f.n)
  from (values
    ('update_copy', array['uuid','text','smallint','boolean','boolean','text','uuid[]','text[]']),
    ('update_console_unit', array['uuid','smallint','boolean','boolean','boolean','text','uuid[]','text[]']),
    ('update_edition', array['uuid','uuid','text','text','boolean','text','boolean'])
  ) as f(n, args);

set local role anon;
select throws_ok(
  $$select public.update_copy('a1c10000-0000-0000-0000-000000000000', 'package', 3::smallint, true, true, '', null, null)$$,
  '42501', null::text, 'anon は update_copy を呼べない');
select throws_ok(
  $$select public.update_console_unit('a1d10000-0000-0000-0000-000000000000', 3::smallint, true, true, true, '', null, null)$$,
  '42501', null::text, 'anon は update_console_unit を呼べない');
select throws_ok(
  $$select public.update_edition('d1e10000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', null, null, false, null, null)$$,
  '42501', null::text, 'anon は update_edition を呼べない');
reset role;

-- ===== 利用者Aとして =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}';

-- ===== update_copy =====
-- C1：項目を書き換え、c1-2 を消し、2枚足す。C2 の写真のIDと存在しないIDを混ぜても、それらは無視される
select public.update_copy(
  'a1c10000-0000-0000-0000-000000000000', 'package', 5::smallint, false, true, '新しいメモ',
  array['a1f10002-0000-0000-0000-000000000000', 'a1f20001-0000-0000-0000-000000000000', '99999999-9999-9999-9999-999999999999']::uuid[],
  array['new-1', 'new-2']);
select results_eq(
  $$select format, condition, has_box, has_manual, memo from public.copies where id = 'a1c10000-0000-0000-0000-000000000000'$$,
  $$values ('package'::text, 5::smallint, false, true, '新しいメモ'::text)$$,
  'update_copy：項目が書き換わる');
select results_eq(
  $$select image_key from public.photos where copy_id = 'a1c10000-0000-0000-0000-000000000000' order by created_at$$,
  $$values ('c1-1'::text), ('c1-3'::text), ('new-1'::text), ('new-2'::text)$$,
  'update_copy：指定の写真だけ消え、足した写真は渡した順で後ろに付く');
select is(
  (select count(*)::int from public.photos where copy_id = 'a1c20000-0000-0000-0000-000000000000'), 1,
  'update_copy：ほかの1本の写真のIDを入れても、その写真は残る');
select lives_ok(
  $$select public.update_copy('a1c10000-0000-0000-0000-000000000000', 'package', 5::smallint, false, true, '', array['99999999-9999-9999-9999-999999999999']::uuid[], null)$$,
  'update_copy：存在しないIDは無視して成功する');

-- C3：ダウンロード版にすると、写真が0枚になる
select public.update_copy('a1c30000-0000-0000-0000-000000000000', 'download', null, null, null, '', '{}', '{}');
select results_eq(
  $$select format, (select count(*)::int from public.photos where copy_id = c.id) from public.copies c where id = 'a1c30000-0000-0000-0000-000000000000'$$,
  $$values ('download'::text, 0)$$,
  'update_copy：ダウンロード版にすると写真が0枚になる');

-- C4：写真5枚のうち2枚を外して2枚足すと5枚
select public.update_copy(
  'a1c40000-0000-0000-0000-000000000000', 'package', 3::smallint, true, true, '',
  array['a1f40001-0000-0000-0000-000000000000', 'a1f40002-0000-0000-0000-000000000000']::uuid[], array['n-1', 'n-2']);
select is(
  (select count(*)::int from public.photos where copy_id = 'a1c40000-0000-0000-0000-000000000000'), 5,
  'update_copy：5枚のうち2枚を外して2枚足すと5枚');

-- C5：写真4枚に2枚足すと上限で失敗し、項目も写真も元のまま
select throws_ok(
  $$select public.update_copy('a1c50000-0000-0000-0000-000000000000', 'package', 1::smallint, false, false, 'changed', '{}', array['x-1', 'x-2'])$$,
  'P0001', 'photo limit exceeded', 'update_copy：5枚を超えると失敗する');
select results_eq(
  $$select condition, memo, (select count(*)::int from public.photos where copy_id = c.id) from public.copies c where id = 'a1c50000-0000-0000-0000-000000000000'$$,
  $$values (3::smallint, 'keep'::text, 4)$$,
  'update_copy：失敗したら項目も写真も元のまま');

select throws_ok(
  $$select public.update_copy('99999999-9999-9999-9999-999999999999', 'package', 3::smallint, true, true, '', '{}', '{}')$$,
  'P0002', null::text, 'update_copy：ないIDは P0002');
select throws_ok(
  $$select public.update_copy('b1c10000-0000-0000-0000-000000000000', 'package', 3::smallint, true, true, '', '{}', '{}')$$,
  'P0002', null::text, 'update_copy：Bの1本は見えず P0002');

-- ===== update_console_unit =====
select public.update_console_unit(
  'a1d10000-0000-0000-0000-000000000000', 4::smallint, false, false, true, '台のメモ',
  array['a1f60001-0000-0000-0000-000000000000']::uuid[], array['u-new']);
select results_eq(
  $$select condition, has_box, has_manual, has_accessories, memo from public.console_units where id = 'a1d10000-0000-0000-0000-000000000000'$$,
  $$values (4::smallint, false, false, true, '台のメモ'::text)$$,
  'update_console_unit：項目が書き換わる');
select results_eq(
  $$select image_key from public.photos where console_unit_id = 'a1d10000-0000-0000-0000-000000000000' order by created_at$$,
  $$values ('u1-2'::text), ('u-new'::text)$$,
  'update_console_unit：写真を消して足せる');
select throws_ok(
  $$select public.update_console_unit('99999999-9999-9999-9999-999999999999', 3::smallint, true, true, true, '', '{}', '{}')$$,
  'P0002', null::text, 'update_console_unit：ないIDは P0002');

-- ===== update_edition =====
-- s1：p_set_image = false なら画像は今のまま、名前などだけ変わる
select public.update_edition('d1e10000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', '新しい名前', '4900000000000', false, 'ignored', null);
select results_eq(
  $$select edition_name, jan, image_key from public.editions where id = 'd1e10000-0000-0000-0000-000000000000'$$,
  $$values ('新しい名前'::text, '4900000000000'::text, 'i1'::text)$$,
  'update_edition：p_set_image = false なら image_key は変わらず、名前などが変わる');
select is((select cover_image_key from public.works where id = 'd1000000-0000-0000-0000-000000000000'), 'i1', 'update_edition：画像を変えなければ代表も変わらない');

-- s2：代表の版の画像を差し替えると、代表も追従する
select public.update_edition('d2e10000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', null, null, true, 'new', null);
select results_eq(
  $$select e.image_key, w.cover_image_key from public.editions e join public.works w on w.id = e.work_id where e.id = 'd2e10000-0000-0000-0000-000000000000'$$,
  $$values ('new'::text, 'new'::text)$$,
  'update_edition：代表の版の画像を差し替えると代表も新しい画像になる');

-- s3：代表の版の画像を外すと、ほかの版の画像が代表になる
select public.update_edition('d3e10000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', null, null, true, null, null);
select is((select cover_image_key from public.works where id = 'd3000000-0000-0000-0000-000000000000'), 'i2', 'update_edition：代表の画像を外すとE2の画像が代表になる');

-- s4：ほかの版に画像がなければ null
select public.update_edition('d4e10000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', null, null, true, null, null);
select is((select cover_image_key from public.works where id = 'd4000000-0000-0000-0000-000000000000'), null, 'update_edition：E2にも画像がなければ代表は null');

-- s5：代表の版で p_cover = false にすると、E2 の画像が代表になる
select public.update_edition('d5e10000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', null, null, false, null, false);
select is((select cover_image_key from public.works where id = 'd5000000-0000-0000-0000-000000000000'), 'i2', 'update_edition：p_cover = false にするとE2の画像が代表になる');

-- s6：E2 で p_cover = true にすると、E2 の画像が代表になる
select public.update_edition('d6e20000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', null, null, false, null, true);
select is((select cover_image_key from public.works where id = 'd6000000-0000-0000-0000-000000000000'), 'i2', 'update_edition：E2で p_cover = true にするとE2の画像が代表になる');

-- s7：代表が null の作品で画像を付けると代表になる
select public.update_edition('d7e10000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', null, null, true, 'first', null);
select is((select cover_image_key from public.works where id = 'd7000000-0000-0000-0000-000000000000'), 'first', 'update_edition：代表が空なら付けた画像が代表になる');

-- s8：同じ場合でも p_cover = false なら null のまま
select public.update_edition('d8e10000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', null, null, true, 'first', false);
select is((select cover_image_key from public.works where id = 'd8000000-0000-0000-0000-000000000000'), null, 'update_edition：p_cover = false なら代表は null のまま');

-- s9：代表がほかの版の画像なら、E1 を差し替えても変わらない
select public.update_edition('d9e10000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', null, null, true, 'replaced', null);
select is((select cover_image_key from public.works where id = 'd9000000-0000-0000-0000-000000000000'), 'i2', 'update_edition：代表がほかの版の画像なら変わらない');

-- s10：代表の版の画像を外すと、ほかの版は機種の並び順（Switch の O2）を先に見る（作成順なら PS5 の O1）
select public.update_edition('dae00000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', null, null, true, null, null);
select is((select cover_image_key from public.works where id = 'da000000-0000-0000-0000-000000000000'), 'o2', 'update_edition：代わりの代表は機種の並び順を先に見る');

-- s11：ほかに画像のある版がなく、p_cover = false で新しい画像を付けると、新しい画像が代表になる
select public.update_edition('dbe10000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', null, null, true, 'z', false);
select is((select cover_image_key from public.works where id = 'db000000-0000-0000-0000-000000000000'), 'z', 'update_edition：ほかに画像がなければ p_cover = false でも新しい画像が代表になる');

select throws_ok(
  $$select public.update_edition('99999999-9999-9999-9999-999999999999', 'a0000001-0000-0000-0000-000000000000', null, null, false, null, null)$$,
  'P0002', null::text, 'update_edition：ないIDは P0002');

select throws_ok(
  $$select public.update_edition('b1e10000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'hacked', null, true, 'hack', true)$$,
  'P0002', null::text, 'update_edition：Bの版は見えず P0002');
select throws_ok(
  $$select public.update_console_unit('b1d10000-0000-0000-0000-000000000000', 5::smallint, false, false, false, 'hacked', array['b1f60001-0000-0000-0000-000000000000']::uuid[], array['hack'])$$,
  'P0002', null::text, 'update_console_unit：Bの台は見えず P0002');

-- Bの行が変わっていないことを、行レベルセキュリティの外（superuser）で確かめる
reset role;
select results_eq(
  $$select e.edition_name, e.image_key, w.cover_image_key from public.editions e join public.works w on w.id = e.work_id where e.id = 'b1e10000-0000-0000-0000-000000000000'$$,
  $$values (null::text, 'b-edition-img'::text, 'b-cover'::text)$$,
  'update_edition：失敗してもBの版と作品の代表画像は元のまま');
select results_eq(
  $$select condition, has_box, memo from public.console_units where id = 'b1d10000-0000-0000-0000-000000000000'$$,
  $$values (2::smallint, true, 'b-unit'::text)$$,
  'update_console_unit：失敗してもBの台は元のまま');
select results_eq(
  $$select image_key from public.photos where console_unit_id = 'b1d10000-0000-0000-0000-000000000000' order by created_at$$,
  $$values ('bu-1'::text)$$,
  'update_console_unit：失敗してもBの台の写真は元のまま');

select * from finish();
rollback;
