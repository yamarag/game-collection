-- supabase/tests/21_registration_functions.test.sql
-- 登録をまとめて行う関数：register_software / register_console
begin;
select plan(41);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.test'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@example.test');

insert into public.platforms (id, owner_id, name, short_label, color, sort_order) values
  ('a0000001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Switch', 'NSW', 'red', 1),
  ('a0000002-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'PS5', 'PS5', 'blue', 2),
  ('b0000001-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Switch', 'NSW', 'red', 1);

-- 作品 W1（代表画像なし、版 E1：1本）、作品 W2（代表画像あり）、Bの作品 WB（版 EB）
insert into public.works (id, owner_id, title, cover_image_key) values
  ('a1000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'W1', null),
  ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'W2', 'cover-w2'),
  ('b1000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'WB', null);
insert into public.editions (id, owner_id, work_id, platform_id) values
  ('a1e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000'),
  ('b1e10000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b1000000-0000-0000-0000-000000000000', 'b0000001-0000-0000-0000-000000000000');
insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
  ('a1c10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1e10000-0000-0000-0000-000000000000', 'package', 3, true, true);

-- ゲーム機：Aの機種の情報 M1（1台）、Bの機種の情報 MB
insert into public.console_models (id, owner_id, platform_id) values
  ('a1b00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000001-0000-0000-0000-000000000000'),
  ('b1b00000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000001-0000-0000-0000-000000000000');
insert into public.console_units (owner_id, console_model_id, condition, has_box, has_manual, has_accessories) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1b00000-0000-0000-0000-000000000000', 3, true, true, true);

-- ===== 権限 =====
select function_privs_are('public', f.n, f.args, 'anon', array[]::text[], 'anon は実行できない: ' || f.n)
  from (values
    ('register_software', array['uuid','text','uuid','uuid','text','text','text','text','text','text','smallint','boolean','boolean','text','text[]']),
    ('register_console', array['uuid','uuid','text','text','text','text','text','text','smallint','boolean','boolean','boolean','text','text[]'])
  ) as f(n, args);
select function_privs_are('public', f.n, f.args, 'authenticated', array['EXECUTE'], 'authenticated は実行できる: ' || f.n)
  from (values
    ('register_software', array['uuid','text','uuid','uuid','text','text','text','text','text','text','smallint','boolean','boolean','text','text[]']),
    ('register_console', array['uuid','uuid','text','text','text','text','text','text','smallint','boolean','boolean','boolean','text','text[]'])
  ) as f(n, args);

set local role anon;
select throws_ok(
  $$select public.register_software(null, 'X', null, 'a0000001-0000-0000-0000-000000000000', null, null, null, 'manual', null, 'download', null, null, null, '', null)$$,
  '42501', null::text, 'anon は register_software を呼べない');
select throws_ok(
  $$select public.register_console(null, 'a0000001-0000-0000-0000-000000000000', null, null, null, null, 'manual', null, 3::smallint, true, true, true, '', null)$$,
  '42501', null::text, 'anon は register_console を呼べない');
reset role;

-- ===== 利用者Aとして =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}';

-- 新しい作品：作品・版・1本・写真2枚
create temp table r1 as
  select public.register_software(
    null, '星降る丘', null, 'a0000001-0000-0000-0000-000000000000', '限定版', '4902370548495',
    'img-1', 'rakuten', '4902370548495',
    'package', 4::smallint, true, false, 'メモ', array['photo-1', 'photo-2']) as r;

select is((select title from public.works where id = (select (r ->> 'work_id')::uuid from r1)), '星降る丘', '新しい作品ができる');
select is((select cover_image_key from public.works where id = (select (r ->> 'work_id')::uuid from r1)), 'img-1', '新しい作品の代表画像は版の画像');
select results_eq(
  $$select work_id, platform_id, edition_name, jan, image_key, source, source_ref from public.editions where id = (select (r ->> 'edition_id')::uuid from r1)$$,
  $$values ((select (r ->> 'work_id')::uuid from r1), 'a0000001-0000-0000-0000-000000000000'::uuid, '限定版'::text, '4902370548495'::text, 'img-1'::text, 'rakuten'::text, '4902370548495'::text)$$,
  '版に機種・名前・JAN・画像・取得元が入る');
select results_eq(
  $$select edition_id, format, condition, has_box, has_manual, memo from public.copies where id = (select (r ->> 'copy_id')::uuid from r1)$$,
  $$values ((select (r ->> 'edition_id')::uuid from r1), 'package'::text, 4::smallint, true, false, 'メモ'::text)$$,
  '1本ができる');
select results_eq(
  $$select image_key from public.photos where copy_id = (select (r ->> 'copy_id')::uuid from r1) order by created_at, image_key$$,
  $$values ('photo-1'::text), ('photo-2'::text)$$,
  '写真が2枚できる');

-- 既存の作品（代表画像なし）へ新しい版
create temp table r2 as
  select public.register_software(
    'a1000000-0000-0000-0000-000000000000', null, null, 'a0000002-0000-0000-0000-000000000000', null, null,
    'img-2', 'yahoo', 'code-2',
    'download', null, null, null, '', null) as r;
select is((select (r ->> 'work_id')::uuid from r2), 'a1000000-0000-0000-0000-000000000000'::uuid, '既存の作品の ID を返す');
select is((select count(*)::int from public.editions where work_id = 'a1000000-0000-0000-0000-000000000000'), 2, '既存の作品に版が増える');
select is((select cover_image_key from public.works where id = 'a1000000-0000-0000-0000-000000000000'), 'img-2', '代表画像が空なら版の画像を入れる');
select is((select format from public.copies where id = (select (r ->> 'copy_id')::uuid from r2)), 'download', 'ダウンロードの1本ができる');

-- 既存の作品（代表画像あり）へ新しい版
select lives_ok(
  $$select public.register_software('a2000000-0000-0000-0000-000000000000', null, null, 'a0000001-0000-0000-0000-000000000000', null, null, 'img-3', 'manual', null, 'download', null, null, null, '', null)$$,
  '代表画像のある作品へ版を足せる');
select is((select cover_image_key from public.works where id = 'a2000000-0000-0000-0000-000000000000'), 'cover-w2', '代表画像はそのまま');

-- 既存の版へ1本
create temp table r3 as
  select public.register_software(
    null, null, 'a1e10000-0000-0000-0000-000000000000', null, null, null, null, null, null,
    'package', 5::smallint, false, false, '', array['photo-3']) as r;
select is((select (r ->> 'edition_id')::uuid from r3), 'a1e10000-0000-0000-0000-000000000000'::uuid, '既存の版の ID を返す');
select is((select (r ->> 'work_id')::uuid from r3), 'a1000000-0000-0000-0000-000000000000'::uuid, '既存の版の作品の ID を返す');
select is((select count(*)::int from public.copies where edition_id = 'a1e10000-0000-0000-0000-000000000000'), 2, '既存の版に1本増える');
select is((select count(*)::int from public.editions where work_id = 'a1000000-0000-0000-0000-000000000000'), 2, '版は増えない');
select is((select count(*)::int from public.photos where copy_id = (select (r ->> 'copy_id')::uuid from r3)), 1, '既存の版への1本にも写真が付く');

-- ダウンロードに写真 → 拒否され、何も残らない
select throws_ok(
  $$select public.register_software(null, '写真つきDL', null, 'a0000001-0000-0000-0000-000000000000', null, null, null, 'manual', null, 'download', null, null, null, '', array['p'])$$,
  'download copies cannot have photos', 'ダウンロードには写真を付けられない');
select is((select count(*)::int from public.works where title = '写真つきDL'), 0, 'ダウンロードに写真で失敗したら作品は残らない');

-- 写真6枚 → 拒否され、何も残らない
select throws_ok(
  $$select public.register_software(null, '写真6枚', null, 'a0000001-0000-0000-0000-000000000000', null, null, null, 'manual', null, 'package', 3::smallint, true, true, '', array['1','2','3','4','5','6'])$$,
  'photo limit exceeded', '写真は5枚まで');
select is((select count(*)::int from public.works where title = '写真6枚'), 0, '写真が多すぎて失敗したら作品は残らない');

-- パッケージで状態なし → check で拒否
select throws_ok(
  $$select public.register_software(null, '状態なし', null, 'a0000001-0000-0000-0000-000000000000', null, null, null, 'manual', null, 'package', null, true, true, '', null)$$,
  '23514', null::text, 'パッケージで状態がなければ拒否する');

-- 他人の行
select throws_ok(
  $$select public.register_software(null, null, 'b1e10000-0000-0000-0000-000000000000', null, null, null, null, null, null, 'download', null, null, null, '', null)$$,
  'P0002', null::text, 'Bの版には足せない');
select throws_ok(
  $$select public.register_software('b1000000-0000-0000-0000-000000000000', null, null, 'a0000001-0000-0000-0000-000000000000', null, null, null, 'manual', null, 'download', null, null, null, '', null)$$,
  '23503', null::text, 'Bの作品には版を足せない');

-- register_console：新しい機種の情報と1台と写真
create temp table r4 as
  select public.register_console(
    null, 'a0000001-0000-0000-0000-000000000000', 'HEG-001', '有機ELモデル ホワイト', '4902370548501',
    'img-c', 'rakuten', '4902370548501',
    4::smallint, true, false, true, '台のメモ', array['cp-1']) as r;
select results_eq(
  $$select platform_id, model_number, color_edition, jan, image_key, source, source_ref from public.console_models where id = (select (r ->> 'model_id')::uuid from r4)$$,
  $$values ('a0000001-0000-0000-0000-000000000000'::uuid, 'HEG-001'::text, '有機ELモデル ホワイト'::text, '4902370548501'::text, 'img-c'::text, 'rakuten'::text, '4902370548501'::text)$$,
  '機種の情報ができる');
select results_eq(
  $$select console_model_id, condition, has_box, has_manual, has_accessories, memo from public.console_units where id = (select (r ->> 'unit_id')::uuid from r4)$$,
  $$values ((select (r ->> 'model_id')::uuid from r4), 4::smallint, true, false, true, '台のメモ'::text)$$,
  '1台ができる');
select is((select count(*)::int from public.photos where console_unit_id = (select (r ->> 'unit_id')::uuid from r4)), 1, '1台に写真が付く');

-- 既存の機種の情報へ1台
create temp table r5 as
  select public.register_console(
    'a1b00000-0000-0000-0000-000000000000', null, null, null, null, null, null, null,
    2::smallint, false, false, false, '', null) as r;
select is((select (r ->> 'model_id')::uuid from r5), 'a1b00000-0000-0000-0000-000000000000'::uuid, '既存の機種の情報の ID を返す');
select is((select count(*)::int from public.console_units where console_model_id = 'a1b00000-0000-0000-0000-000000000000'), 2, '既存の機種の情報に1台増える');
select is((select count(*)::int from public.console_models), 2, '機種の情報は増えない（A の見える分：M1 と新しい1つ）');

select throws_ok(
  $$select public.register_console('b1b00000-0000-0000-0000-000000000000', null, null, null, null, null, null, null, 3::smallint, true, true, true, '', null)$$,
  'P0002', null::text, 'Bの機種の情報には足せない');
select throws_ok(
  $$select public.register_console(null, 'b0000001-0000-0000-0000-000000000000', null, null, null, null, 'manual', null, 3::smallint, true, true, true, '', null)$$,
  '23503', null::text, 'Bの機種では機種の情報を作れない');

-- ===== postgres に戻して、Bの行が変わっていないことを確かめる =====
reset role;
select is((select count(*)::int from public.copies where edition_id = 'b1e10000-0000-0000-0000-000000000000'), 0, 'Bの版に1本は増えていない');
select is((select count(*)::int from public.editions where work_id = 'b1000000-0000-0000-0000-000000000000'), 1, 'Bの作品に版は増えていない');
select is((select count(*)::int from public.console_units where console_model_id = 'b1b00000-0000-0000-0000-000000000000'), 0, 'Bの機種の情報に1台は増えていない');
select is((select owner_id from public.works where title = '星降る丘'), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, '作った行は呼んだ人のもの');

select * from finish();
rollback;
