-- supabase/tests/24_cover_after_move_and_delete.test.sql
-- 版の付け替え（move_edition）と最後の1本の削除（delete_copy）のあとの、作品の代表画像（イシュー #59）
-- 代表画像の決まりは update_edition（#31）と同じ：代表が動いた版・消えた版の画像なら、
-- 同じ作品のほかの版で画像があるもの（機種の並び順、同じなら版の作成順、それも同じなら版のIDで最初）の画像にする。なければ null。
-- 移した先の作品の代表画像が空なら、移した版の画像を入れる（register_software・update_edition と同じ）。
begin;
select plan(31);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.test');

-- 機種の並び順：Switch(1) が先、PS5(2) が後
insert into public.platforms (id, owner_id, name, short_label, color, sort_order) values
  ('a0000001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Switch', 'NSW', 'red', 1),
  ('a0000002-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'PS5', 'PS5', 'blue', 2);

-- 画像が行から参照されているか。中継役は relay/src/backup/tables.ts の IMAGE_COLUMNS の列から参照を集め、
-- どこからも参照されない画像を記録して30日後に消す（relay/src/images/gc.ts）。行レベルセキュリティの外で調べる。
create function pg_temp.image_referenced(p_key text) returns boolean language sql as $f$
  select exists (select 1 from public.works where cover_image_key = p_key)
      or exists (select 1 from public.editions where image_key = p_key)
      or exists (select 1 from public.console_models where image_key = p_key)
      or exists (select 1 from public.photos where image_key = p_key)
$f$;

-- ===== move_edition の材料：作品 m1〜m6 と移す先 =====
-- m1：代表 m1-a。版 E1（Switch・m1-a）、E2（PS5・m1-b）。E1 を代表が空の作品 m1t へ移す
-- m2：代表 m2-x。版 E0（Switch・m2-x）、O1（PS5・m2-o1、先に作成）、O2（Switch・m2-o2、後に作成）。E0 を代表のある作品 m2t へ移す
-- m3：代表 m3-a。版 E1（Switch・m3-a）、E2（PS5・画像なし）。E1 を新しい作品として独立させる
-- m4：代表 m4-b。版 E1（Switch・m4-a）、E2（PS5・m4-b）。E1（代表でない）を新しい作品として独立させる
-- m5：代表 m5-b。版 E1（Switch・画像なし）、E2（PS5・m5-b）。E1 を代表が空の作品 m5t へ移す
-- m6：代表 m6-a。版 E1（Switch・m6-a）だけ。E1 を代表が空の作品 m6t へ移す（m6 は消える）
-- m7：代表 m7-x。版 E0（Switch・m7-x）、L（PS5・m7-late、後に作成）、F（PS5・m7-early、先に作成）。E0 を独立させる
insert into public.works (id, owner_id, title, cover_image_key) values
  ('e1000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'm1', 'm1-a'),
  ('e1f00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'm1t', null),
  ('e2000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'm2', 'm2-x'),
  ('e2f00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'm2t', 'm2t-cover'),
  ('e3000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'm3', 'm3-a'),
  ('e4000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'm4', 'm4-b'),
  ('e5000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'm5', 'm5-b'),
  ('e5f00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'm5t', null),
  ('e6000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'm6', 'm6-a'),
  ('e6f00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'm6t', null),
  ('e7000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'm7', 'm7-x');
insert into public.editions (id, owner_id, work_id, platform_id, image_key, created_at) values
  ('e1e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e1000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'm1-a', now()),
  ('e1e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e1000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'm1-b', now() + interval '1 second'),
  ('e2e00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e2000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'm2-x', now() + interval '2 second'),
  ('e2e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e2000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'm2-o1', now() - interval '10 second'),
  ('e2e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e2000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'm2-o2', now() - interval '5 second'),
  ('e2fe0000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e2f00000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'm2t-cover', now()),
  ('e3e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e3000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'm3-a', now()),
  ('e3e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e3000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', null, now() + interval '1 second'),
  ('e4e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e4000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'm4-a', now()),
  ('e4e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e4000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'm4-b', now() + interval '1 second'),
  ('e5e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e5000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', null, now()),
  ('e5e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e5000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'm5-b', now() + interval '1 second'),
  ('e6e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e6000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'm6-a', now()),
  ('e7e00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e7000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'm7-x', now()),
  ('e7e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e7000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'm7-late', now() - interval '5 second'),
  ('e7e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'e7000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'm7-early', now() - interval '10 second');

-- ===== delete_copy の材料：作品 d1〜d5 =====
-- d1：代表 d1-old。版 E1（Switch・d1-old、1本 c1）、E2（PS5・d1-b、1本）。c1 を消す
-- d2：代表 d2-x。版 E0（Switch・d2-x、1本 c0）、O1（PS5・d2-o1、先に作成）、O2（Switch・d2-o2、後に作成）。c0 を消す
-- d3：代表 d3-old。版 E1（Switch・d3-old、1本 c1）、E2（PS5・画像なし）。c1 を消す
-- d4：代表 d4-b。版 E1（Switch・d4-old、1本 c1）、E2（PS5・d4-b）。c1（代表でない版）を消す
-- d5：代表 d5-a。版 E1（Switch・d5-a、1本 c1・c2）。c1 を消す（版は残る）
-- d8：代表 d8-x。版 E0（Switch・d8-x、1本 c0）、L（PS5・d8-late、後に作成）、F（PS5・d8-early、先に作成）。c0 を消す
insert into public.works (id, owner_id, title, cover_image_key) values
  ('f1000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd1', 'd1-old'),
  ('f2000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd2', 'd2-x'),
  ('f3000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd3', 'd3-old'),
  ('f4000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd4', 'd4-b'),
  ('f5000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd5', 'd5-a'),
  ('f8000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd8', 'd8-x');
insert into public.editions (id, owner_id, work_id, platform_id, image_key, created_at) values
  ('f1e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f1000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'd1-old', now()),
  ('f1e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f1000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'd1-b', now() + interval '1 second'),
  ('f2e00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f2000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'd2-x', now() + interval '2 second'),
  ('f2e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f2000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'd2-o1', now() - interval '10 second'),
  ('f2e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f2000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'd2-o2', now() - interval '5 second'),
  ('f3e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f3000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'd3-old', now()),
  ('f3e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f3000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', null, now() + interval '1 second'),
  ('f4e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f4000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'd4-old', now()),
  ('f4e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f4000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'd4-b', now() + interval '1 second'),
  ('f5e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f5000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'd5-a', now()),
  ('f8e00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f8000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'd8-x', now()),
  ('f8e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f8000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'd8-late', now() - interval '5 second'),
  ('f8e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f8000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'd8-early', now() - interval '10 second');
insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
  ('f1c10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f1e10000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('f1c20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f1e20000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('f2c00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f2e00000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('f3c10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f3e10000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('f4c10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f4e10000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('f5c10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f5e10000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('f5c20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f5e10000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('f8c00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f8e00000-0000-0000-0000-000000000000', 'package', 3, true, true);

-- ===== move_edition =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}';

select public.move_edition('e1e10000-0000-0000-0000-000000000000', 'e1f00000-0000-0000-0000-000000000000');
select is((select cover_image_key from public.works where id = 'e1000000-0000-0000-0000-000000000000'), 'm1-b', 'move_edition：代表だった版を移すと、元の作品の代表はほかの版の画像になる');
select is((select cover_image_key from public.works where id = 'e1f00000-0000-0000-0000-000000000000'), 'm1-a', 'move_edition：移した先の代表が空なら、移した版の画像が代表になる');

select public.move_edition('e2e00000-0000-0000-0000-000000000000', 'e2f00000-0000-0000-0000-000000000000');
select is((select cover_image_key from public.works where id = 'e2000000-0000-0000-0000-000000000000'), 'm2-o2', 'move_edition：代わりの代表は機種の並び順を先に見る');
select is((select cover_image_key from public.works where id = 'e2f00000-0000-0000-0000-000000000000'), 'm2t-cover', 'move_edition：移した先に代表があれば変えない');

select set_config('test.m3_new', public.move_edition('e3e10000-0000-0000-0000-000000000000', null)::text, true);
select is((select cover_image_key from public.works where id = 'e3000000-0000-0000-0000-000000000000'), null, 'move_edition：独立させた版のほかに画像がなければ、元の作品の代表は null');
select is((select cover_image_key from public.works where id = current_setting('test.m3_new')::uuid), 'm3-a', 'move_edition：独立させた新しい作品の代表は、移した版の画像');

select set_config('test.m4_new', public.move_edition('e4e10000-0000-0000-0000-000000000000', null)::text, true);
select is((select cover_image_key from public.works where id = 'e4000000-0000-0000-0000-000000000000'), 'm4-b', 'move_edition：代表でない版を独立させても、元の作品の代表は変わらない');
select is((select cover_image_key from public.works where id = current_setting('test.m4_new')::uuid), 'm4-a', 'move_edition：代表でない版を独立させても、新しい作品の代表は移した版の画像');

select public.move_edition('e5e10000-0000-0000-0000-000000000000', 'e5f00000-0000-0000-0000-000000000000');
select is((select cover_image_key from public.works where id = 'e5000000-0000-0000-0000-000000000000'), 'm5-b', 'move_edition：画像のない版を移しても、元の作品の代表は変わらない');
select is((select cover_image_key from public.works where id = 'e5f00000-0000-0000-0000-000000000000'), null, 'move_edition：画像のない版を移しても、移した先の代表は null のまま');

select public.move_edition('e6e10000-0000-0000-0000-000000000000', 'e6f00000-0000-0000-0000-000000000000');
select is((select count(*)::int from public.works where id = 'e6000000-0000-0000-0000-000000000000'), 0, 'move_edition：最後の版を移すと元の作品は消える');
select is((select cover_image_key from public.works where id = 'e6f00000-0000-0000-0000-000000000000'), 'm6-a', 'move_edition：最後の版を移しても、移した先の代表が空なら移した版の画像が代表になる');

select public.move_edition('e7e00000-0000-0000-0000-000000000000', null);
select is((select cover_image_key from public.works where id = 'e7000000-0000-0000-0000-000000000000'), 'm7-early', 'move_edition：同じ機種なら、代わりの代表は版の作成順で選ぶ');

-- ===== delete_copy =====
select is(public.delete_copy('f1c10000-0000-0000-0000-000000000000'), 'edition', 'delete_copy：代表だった版の最後の1本を消すと版も消える');
select is((select cover_image_key from public.works where id = 'f1000000-0000-0000-0000-000000000000'), 'd1-b', 'delete_copy：消えた版が代表なら、代表はほかの版の画像になる');

select is(public.delete_copy('f2c00000-0000-0000-0000-000000000000'), 'edition', 'delete_copy：O1・O2 のある作品の版の最後の1本を消すと版も消える');
select is((select cover_image_key from public.works where id = 'f2000000-0000-0000-0000-000000000000'), 'd2-o2', 'delete_copy：代わりの代表は機種の並び順を先に見る');

select is(public.delete_copy('f3c10000-0000-0000-0000-000000000000'), 'edition', 'delete_copy：画像のない版が残る作品の版の最後の1本を消すと版も消える');
select is((select cover_image_key from public.works where id = 'f3000000-0000-0000-0000-000000000000'), null, 'delete_copy：ほかの版に画像がなければ代表は null');

select is(public.delete_copy('f4c10000-0000-0000-0000-000000000000'), 'edition', 'delete_copy：代表でない版の最後の1本を消すと版も消える');
select is((select cover_image_key from public.works where id = 'f4000000-0000-0000-0000-000000000000'), 'd4-b', 'delete_copy：代表でない版が消えても代表は変わらない');

select is(public.delete_copy('f5c10000-0000-0000-0000-000000000000'), 'copy', 'delete_copy：1本が残る版の1本を消すと1本だけ消える');
select is((select cover_image_key from public.works where id = 'f5000000-0000-0000-0000-000000000000'), 'd5-a', 'delete_copy：版が残れば代表は変わらない');

select is(public.delete_copy('f8c00000-0000-0000-0000-000000000000'), 'edition', 'delete_copy：同じ機種の版が残る作品の版の最後の1本を消すと版も消える');
select is((select cover_image_key from public.works where id = 'f8000000-0000-0000-0000-000000000000'), 'd8-early', 'delete_copy：同じ機種なら、代わりの代表は版の作成順で選ぶ');

-- 消えた版の画像が、どの行からも参照されなくなる（中継役の30日後の削除の対象になる）
reset role;
select is(pg_temp.image_referenced('d1-old'), false, 'delete_copy：代表だった消えた版の画像は、どこからも参照されない');
select is(pg_temp.image_referenced('d3-old'), false, 'delete_copy：代わりがなくても、代表だった消えた版の画像はどこからも参照されない');
select is(pg_temp.image_referenced('d4-old'), false, 'delete_copy：代表でない消えた版の画像も、どこからも参照されない');

-- ===== delete_copy：消す途中で版が別の作品へ移っても、移った先の作品の代表を見直す（#48 のロックの形） =====
-- 作品 d6（版 E1：d6-old、1本 c1）、移った先の作品 d7（代表 d6-old、版 E2：d7-b）。
-- 1本を消すときに版を d7 へ移すトリガーで、ロックの前に読んだ作品と版を消すときの作品が違う場合を作る。
-- d7 の代表は、移ってきた版の画像（d6-old）を指しているとする。
insert into public.works (id, owner_id, title, cover_image_key) values
  ('f6000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd6', null),
  ('f7000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd7', 'd6-old');
insert into public.editions (id, owner_id, work_id, platform_id, image_key, created_at) values
  ('f6e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f6000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'd6-old', now()),
  ('f7e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f7000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'd7-b', now());
insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
  ('f6c10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f6e10000-0000-0000-0000-000000000000', 'package', 3, true, true);
create function pg_temp.move_edition_on_copy_delete() returns trigger language plpgsql as $f$
begin
  if old.id = 'f6c10000-0000-0000-0000-000000000000' then
    update public.editions set work_id = 'f7000000-0000-0000-0000-000000000000' where id = old.edition_id;
  end if;
  return old;
end
$f$;
create trigger move_edition_on_copy_delete before delete on public.copies
  for each row execute function pg_temp.move_edition_on_copy_delete();

set local role authenticated;
select is(public.delete_copy('f6c10000-0000-0000-0000-000000000000'), 'edition', 'delete_copy：移った先の作品にほかの版があれば edition を返す');
reset role;
select is((select cover_image_key from public.works where id = 'f7000000-0000-0000-0000-000000000000'), 'd7-b', 'delete_copy：移った先の作品の代表を、残った版の画像に見直す');
select is(pg_temp.image_referenced('d6-old'), false, 'delete_copy：移った先で消えた版の画像は、どこからも参照されない');

select * from finish();
rollback;
