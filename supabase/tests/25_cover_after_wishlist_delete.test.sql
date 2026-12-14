-- supabase/tests/25_cover_after_wishlist_delete.test.sql
-- 購入予定を外して版が消えたあとの、作品の代表画像（イシュー #62）
-- 観点は 24_cover_after_move_and_delete.test.sql の delete_copy と同じ。代表画像の決まりも同じ（#59）：
-- 代表が消えた版の画像なら、同じ作品のほかの版で画像があるもの（機種の並び順、同じなら版の作成順、
-- それも同じなら版のIDで最初）の画像にする。なければ null。
begin;
select plan(18);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.test');

-- 機種の並び順：Switch(1) が先、PS5(2) が後
insert into public.platforms (id, owner_id, name, short_label, color, sort_order) values
  ('a0000001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Switch', 'NSW', 'red', 1),
  ('a0000002-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'PS5', 'PS5', 'blue', 2);

-- 画像が行から参照されているか（24 と同じ。中継役が参照を集める列）。行レベルセキュリティの外で調べる。
create function pg_temp.image_referenced(p_key text) returns boolean language sql as $f$
  select exists (select 1 from public.works where cover_image_key = p_key)
      or exists (select 1 from public.editions where image_key = p_key)
      or exists (select 1 from public.console_models where image_key = p_key)
      or exists (select 1 from public.photos where image_key = p_key)
$f$;

-- ===== 材料：作品 w1〜w5、w8 =====
-- w1：代表 w1-old。版 E1（Switch・w1-old、購入予定 i1）、E2（PS5・w1-b、1本）。i1 を外す
-- w2：代表 w2-x。版 E0（Switch・w2-x、購入予定 i0）、O1（PS5・w2-o1、先に作成）、O2（Switch・w2-o2、後に作成）。i0 を外す
-- w3：代表 w3-old。版 E1（Switch・w3-old、購入予定 i1）、E2（PS5・画像なし）。i1 を外す
-- w4：代表 w4-b。版 E1（Switch・w4-old、購入予定 i1）、E2（PS5・w4-b）。i1（代表でない版）を外す
-- w5：代表 w5-a。版 E1（Switch・w5-a、購入予定 i1・i2）。i1 を外す（版は残る）
-- w8：代表 w8-x。版 E0（Switch・w8-x、購入予定 i0）、L（PS5・w8-late、後に作成）、F（PS5・w8-early、先に作成）。i0 を外す
insert into public.works (id, owner_id, title, cover_image_key) values
  ('b1000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'w1', 'w1-old'),
  ('b2000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'w2', 'w2-x'),
  ('b3000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'w3', 'w3-old'),
  ('b4000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'w4', 'w4-b'),
  ('b5000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'w5', 'w5-a'),
  ('b8000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'w8', 'w8-x');
insert into public.editions (id, owner_id, work_id, platform_id, image_key, created_at) values
  ('b1e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b1000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'w1-old', now()),
  ('b1e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b1000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'w1-b', now() + interval '1 second'),
  ('b2e00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b2000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'w2-x', now() + interval '2 second'),
  ('b2e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b2000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'w2-o1', now() - interval '10 second'),
  ('b2e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b2000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'w2-o2', now() - interval '5 second'),
  ('b3e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b3000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'w3-old', now()),
  ('b3e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b3000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', null, now() + interval '1 second'),
  ('b4e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b4000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'w4-old', now()),
  ('b4e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b4000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'w4-b', now() + interval '1 second'),
  ('b5e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b5000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'w5-a', now()),
  ('b8e00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b8000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'w8-x', now()),
  ('b8e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b8000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'w8-late', now() - interval '5 second'),
  ('b8e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b8000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'w8-early', now() - interval '10 second');
insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
  ('b1c20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b1e20000-0000-0000-0000-000000000000', 'package', 3, true, true);
insert into public.wishlist_items (id, owner_id, edition_id) values
  ('b1a10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b1e10000-0000-0000-0000-000000000000'),
  ('b2a00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b2e00000-0000-0000-0000-000000000000'),
  ('b3a10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b3e10000-0000-0000-0000-000000000000'),
  ('b4a10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b4e10000-0000-0000-0000-000000000000'),
  ('b5a10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b5e10000-0000-0000-0000-000000000000'),
  ('b5a20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b5e10000-0000-0000-0000-000000000000'),
  ('b8a00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b8e00000-0000-0000-0000-000000000000');

-- ===== delete_wishlist_item =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}';

select is(public.delete_wishlist_item('b1a10000-0000-0000-0000-000000000000'), 'edition', 'delete_wishlist_item：代表だった版の最後の購入予定を外すと版も消える');
select is((select cover_image_key from public.works where id = 'b1000000-0000-0000-0000-000000000000'), 'w1-b', 'delete_wishlist_item：消えた版が代表なら、代表はほかの版の画像になる');

select is(public.delete_wishlist_item('b2a00000-0000-0000-0000-000000000000'), 'edition', 'delete_wishlist_item：O1・O2 のある作品の版の最後の購入予定を外すと版も消える');
select is((select cover_image_key from public.works where id = 'b2000000-0000-0000-0000-000000000000'), 'w2-o2', 'delete_wishlist_item：代わりの代表は機種の並び順を先に見る');

select is(public.delete_wishlist_item('b3a10000-0000-0000-0000-000000000000'), 'edition', 'delete_wishlist_item：画像のない版が残る作品の版の最後の購入予定を外すと版も消える');
select is((select cover_image_key from public.works where id = 'b3000000-0000-0000-0000-000000000000'), null, 'delete_wishlist_item：ほかの版に画像がなければ代表は null');

select is(public.delete_wishlist_item('b4a10000-0000-0000-0000-000000000000'), 'edition', 'delete_wishlist_item：代表でない版の最後の購入予定を外すと版も消える');
select is((select cover_image_key from public.works where id = 'b4000000-0000-0000-0000-000000000000'), 'w4-b', 'delete_wishlist_item：代表でない版が消えても代表は変わらない');

select is(public.delete_wishlist_item('b5a10000-0000-0000-0000-000000000000'), 'item', 'delete_wishlist_item：購入予定が残る版の購入予定を外すと購入予定だけ消える');
select is((select cover_image_key from public.works where id = 'b5000000-0000-0000-0000-000000000000'), 'w5-a', 'delete_wishlist_item：版が残れば代表は変わらない');

select is(public.delete_wishlist_item('b8a00000-0000-0000-0000-000000000000'), 'edition', 'delete_wishlist_item：同じ機種の版が残る作品の版の最後の購入予定を外すと版も消える');
select is((select cover_image_key from public.works where id = 'b8000000-0000-0000-0000-000000000000'), 'w8-early', 'delete_wishlist_item：同じ機種なら、代わりの代表は版の作成順で選ぶ');

-- 消えた版の画像が、どの行からも参照されなくなる（中継役の30日後の削除の対象になる）
reset role;
select is(pg_temp.image_referenced('w1-old'), false, 'delete_wishlist_item：代表だった消えた版の画像は、どこからも参照されない');
select is(pg_temp.image_referenced('w3-old'), false, 'delete_wishlist_item：代わりがなくても、代表だった消えた版の画像はどこからも参照されない');
select is(pg_temp.image_referenced('w4-old'), false, 'delete_wishlist_item：代表でない消えた版の画像も、どこからも参照されない');

-- ===== 外す途中で版が別の作品へ移っても、移った先の作品の代表を見直す（#40 のロックの形） =====
-- 作品 w6（版 E1：w6-old、購入予定 i1）、移った先の作品 w7（代表 w6-old、版 E2：w7-b）。
-- 購入予定を外すときに版を w7 へ移すトリガーで、ロックの前に読んだ作品と版を消すときの作品が違う場合を作る。
-- w7 の代表は、移ってきた版の画像（w6-old）を指しているとする。
insert into public.works (id, owner_id, title, cover_image_key) values
  ('b6000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'w6', null),
  ('b7000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'w7', 'w6-old');
insert into public.editions (id, owner_id, work_id, platform_id, image_key, created_at) values
  ('b6e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b6000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'w6-old', now()),
  ('b7e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b7000000-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000', 'w7-b', now());
insert into public.wishlist_items (id, owner_id, edition_id) values
  ('b6a10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b6e10000-0000-0000-0000-000000000000');
create function pg_temp.move_edition_on_wishlist_delete() returns trigger language plpgsql as $f$
begin
  if old.id = 'b6a10000-0000-0000-0000-000000000000' then
    update public.editions set work_id = 'b7000000-0000-0000-0000-000000000000' where id = old.edition_id;
  end if;
  return old;
end
$f$;
create trigger move_edition_on_wishlist_delete before delete on public.wishlist_items
  for each row execute function pg_temp.move_edition_on_wishlist_delete();

set local role authenticated;
select is(public.delete_wishlist_item('b6a10000-0000-0000-0000-000000000000'), 'edition', 'delete_wishlist_item：移った先の作品にほかの版があれば edition を返す');
reset role;
select is((select cover_image_key from public.works where id = 'b7000000-0000-0000-0000-000000000000'), 'w7-b', 'delete_wishlist_item：移った先の作品の代表を、残った版の画像に見直す');
select is(pg_temp.image_referenced('w6-old'), false, 'delete_wishlist_item：移った先で消えた版の画像は、どこからも参照されない');

select * from finish();
rollback;
