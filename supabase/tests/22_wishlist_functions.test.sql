-- supabase/tests/22_wishlist_functions.test.sql
-- 購入予定の関数：add_wishlist_item / delete_wishlist_item / register_purchase
begin;
select plan(57);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.test'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@example.test');

insert into public.platforms (id, owner_id, name, short_label, color, sort_order) values
  ('a0000001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Switch', 'NSW', 'red', 1),
  ('a0000002-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'PS5', 'PS5', 'blue', 2),
  ('b0000001-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Switch', 'NSW', 'red', 1);

-- 作品 W1（版 E1：1本）、Bの作品 WB（版 EB、購入予定 IB）
insert into public.works (id, owner_id, title) values
  ('a1000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'W1'),
  ('b1000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'WB');
insert into public.editions (id, owner_id, work_id, platform_id) values
  ('a1e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000'),
  ('b1e10000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b1000000-0000-0000-0000-000000000000', 'b0000001-0000-0000-0000-000000000000');
insert into public.copies (owner_id, edition_id, format, condition, has_box, has_manual) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1e10000-0000-0000-0000-000000000000', 'package', 3, true, true);
insert into public.wishlist_items (id, owner_id, edition_id) values
  ('b1f00000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b1e10000-0000-0000-0000-000000000000');

-- ===== 権限 =====
select function_privs_are('public', f.n, f.args, 'anon', array[]::text[], 'anon は実行できない: ' || f.n)
  from (values
    ('add_wishlist_item', array['uuid','text','uuid','uuid','text','text','text','text','text','text']),
    ('delete_wishlist_item', array['uuid']),
    ('register_purchase', array['uuid','uuid','text','uuid','uuid','text','text','text','text','text','text','smallint','boolean','boolean','text','text[]'])
  ) as f(n, args);
select function_privs_are('public', f.n, f.args, 'authenticated', array['EXECUTE'], 'authenticated は実行できる: ' || f.n)
  from (values
    ('add_wishlist_item', array['uuid','text','uuid','uuid','text','text','text','text','text','text']),
    ('delete_wishlist_item', array['uuid']),
    ('register_purchase', array['uuid','uuid','text','uuid','uuid','text','text','text','text','text','text','smallint','boolean','boolean','text','text[]'])
  ) as f(n, args);

set local role anon;
select throws_ok(
  $$select public.add_wishlist_item(null, 'X', null, 'a0000001-0000-0000-0000-000000000000', null, null, null, 'manual', null, '')$$,
  '42501', null::text, 'anon は add_wishlist_item を呼べない');
select throws_ok(
  $$select public.delete_wishlist_item('b1f00000-0000-0000-0000-000000000000')$$,
  '42501', null::text, 'anon は delete_wishlist_item を呼べない');
select throws_ok(
  $$select public.register_purchase('b1f00000-0000-0000-0000-000000000000', null, null, 'b1e10000-0000-0000-0000-000000000000', null, null, null, null, null, null, 'download', null, null, null, '', null)$$,
  '42501', null::text, 'anon は register_purchase を呼べない');
reset role;

-- ===== 利用者Aとして =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}';

-- 新しい作品：作品・版（1本なし）・購入予定
create temp table r1 as
  select public.add_wishlist_item(
    null, '月の庭', null, 'a0000002-0000-0000-0000-000000000000', '限定版', '4902370548495',
    'img-1', 'rakuten', '4902370548495', '安ければ') as r;
select is((select title from public.works where id = (select (r ->> 'work_id')::uuid from r1)), '月の庭', '新しい作品ができる');
select is((select cover_image_key from public.works where id = (select (r ->> 'work_id')::uuid from r1)), 'img-1', '代表画像は版の画像');
select results_eq(
  $$select work_id, platform_id, edition_name, jan, image_key, source, source_ref from public.editions where id = (select (r ->> 'edition_id')::uuid from r1)$$,
  $$values ((select (r ->> 'work_id')::uuid from r1), 'a0000002-0000-0000-0000-000000000000'::uuid, '限定版'::text, '4902370548495'::text, 'img-1'::text, 'rakuten'::text, '4902370548495'::text)$$,
  '版に機種・名前・JAN・画像・取得元が入る');
select is((select count(*)::int from public.copies where edition_id = (select (r ->> 'edition_id')::uuid from r1)), 0, '1本は作らない');
select results_eq(
  $$select edition_id, memo from public.wishlist_items where id = (select (r ->> 'item_id')::uuid from r1)$$,
  $$values ((select (r ->> 'edition_id')::uuid from r1), '安ければ'::text)$$,
  '購入予定ができる');
select is((select (r ->> 'already')::boolean from r1), false, 'already は false');

-- 同じ版をもう一度：行は増えない
create temp table r2 as
  select public.add_wishlist_item(null, null, (select (r ->> 'edition_id')::uuid from r1), null, null, null, null, null, null, '別のメモ') as r;
select is((select (r ->> 'item_id')::uuid from r2), (select (r ->> 'item_id')::uuid from r1), '同じ版は今の行を返す');
select is((select (r ->> 'already')::boolean from r2), true, 'already は true');
select is((select count(*)::int from public.wishlist_items where edition_id = (select (r ->> 'edition_id')::uuid from r1)), 1, '同じ版の購入予定は1行のまま');

-- 既存の版（1本あり）：版は増えず購入予定だけ
create temp table r3 as
  select public.add_wishlist_item(null, null, 'a1e10000-0000-0000-0000-000000000000', null, null, null, null, null, null, null) as r;
select is((select (r ->> 'edition_id')::uuid from r3), 'a1e10000-0000-0000-0000-000000000000'::uuid, '既存の版を返す');
select is((select count(*)::int from public.editions where work_id = 'a1000000-0000-0000-0000-000000000000'), 1, '版は増えない');
select is((select memo from public.wishlist_items where id = (select (r ->> 'item_id')::uuid from r3)), '', 'メモが null なら空');

-- Bの版
select throws_ok(
  $$select public.add_wishlist_item(null, null, 'b1e10000-0000-0000-0000-000000000000', null, null, null, null, null, null, '')$$,
  'P0002', null::text, 'Bの版には入れられない');

-- 1本ある版を外す：版も作品も残る
select is(public.delete_wishlist_item((select (r ->> 'item_id')::uuid from r3)), 'item', '1本ある版は購入予定だけ消える');
select is((select count(*)::int from public.editions where id = 'a1e10000-0000-0000-0000-000000000000'), 1, '版は残る');

-- 作品にほかの版がある、1本もない版を外す：版だけ消える
create temp table r4 as
  select public.add_wishlist_item('a1000000-0000-0000-0000-000000000000', null, null, 'a0000002-0000-0000-0000-000000000000', null, null, 'img-w1', 'manual', null, '') as r;
select is((select cover_image_key from public.works where id = 'a1000000-0000-0000-0000-000000000000'), 'img-w1', '既存の作品の代表画像が空なら入れる');
select is(public.delete_wishlist_item((select (r ->> 'item_id')::uuid from r4)), 'edition', '1本もない版は版も消える');
select is((select count(*)::int from public.editions where id = (select (r ->> 'edition_id')::uuid from r4)), 0, '版が消える');
select is((select count(*)::int from public.works where id = 'a1000000-0000-0000-0000-000000000000'), 1, '作品は残る');

-- 作品の唯一の版：作品も消える
select is(public.delete_wishlist_item((select (r ->> 'item_id')::uuid from r1)), 'work', '唯一の版なら作品も消える');
select is((select count(*)::int from public.works where id = (select (r ->> 'work_id')::uuid from r1)), 0, '作品が消える');
select throws_ok(
  $$select public.delete_wishlist_item((select (r ->> 'item_id')::uuid from r1))$$,
  'P0002', null::text, '消した購入予定は見つからない');
select throws_ok(
  $$select public.delete_wishlist_item('b1f00000-0000-0000-0000-000000000000')$$,
  'P0002', null::text, 'Bの購入予定は消せない');

-- register_purchase：購入予定の版へ
create temp table r5 as
  select public.add_wishlist_item(null, '星の海', null, 'a0000001-0000-0000-0000-000000000000', null, null, null, 'manual', null, '') as r;
create temp table p5 as
  select public.register_purchase(
    (select (r ->> 'item_id')::uuid from r5),
    null, null, (select (r ->> 'edition_id')::uuid from r5), null, null, null, null, null, null,
    'package', 4::smallint, true, true, '', array['photo-1']) as r;
select is((select (r ->> 'edition_id')::uuid from p5), (select (r ->> 'edition_id')::uuid from r5), '購入予定の版に登録する');
select is((select count(*)::int from public.copies where edition_id = (select (r ->> 'edition_id')::uuid from r5)), 1, '1本できる');
select is((select count(*)::int from public.wishlist_items where id = (select (r ->> 'item_id')::uuid from r5)), 0, '購入予定から外れる');

-- register_purchase：同じ作品の別の版
create temp table r6 as
  select public.add_wishlist_item(null, '風の街', null, 'a0000001-0000-0000-0000-000000000000', null, null, null, 'manual', null, '') as r;
create temp table p6 as
  select public.register_purchase(
    (select (r ->> 'item_id')::uuid from r6),
    (select (r ->> 'work_id')::uuid from r6), null, null, 'a0000002-0000-0000-0000-000000000000', '限定版', null, null, 'manual', null,
    'download', null, null, null, '', null) as r;
select isnt((select (r ->> 'edition_id')::uuid from p6), (select (r ->> 'edition_id')::uuid from r6), '新しい版に登録する');
select is((select count(*)::int from public.copies where edition_id = (select (r ->> 'edition_id')::uuid from p6)), 1, '新しい版に1本');
select is((select count(*)::int from public.editions where id = (select (r ->> 'edition_id')::uuid from r6)), 0, '購入予定の版は消える');
select is((select count(*)::int from public.works where id = (select (r ->> 'work_id')::uuid from r6)), 1, '作品は残る');

-- 消された購入予定：何も作らない
select throws_ok(
  $$select public.register_purchase((select (r ->> 'item_id')::uuid from r6), null, '幻', null, 'a0000001-0000-0000-0000-000000000000', null, null, null, 'manual', null, 'download', null, null, null, '', null)$$,
  'P0002', null::text, '消された購入予定では登録しない');
select is((select count(*)::int from public.works where title = '幻'), 0, '作品は作られない');
select throws_ok(
  $$select public.register_purchase('b1f00000-0000-0000-0000-000000000000', null, null, 'b1e10000-0000-0000-0000-000000000000', null, null, null, null, null, null, 'download', null, null, null, '', null)$$,
  'P0002', null::text, 'Bの購入予定では登録できない');

-- ===== 同じ JAN の版がもう購入予定にあるとき（#40） =====
-- 新しい作品として入れても、作品・版・購入予定は増えず、今の行を already = true で返す
create temp table j1 as
  select public.add_wishlist_item(
    null, '雪の森', null, 'a0000001-0000-0000-0000-000000000000', null, '4988888000017',
    null, 'manual', null, '最初のメモ') as r;
create temp table j2 as
  select public.add_wishlist_item(
    null, '雪の森', null, 'a0000001-0000-0000-0000-000000000000', null, '4988888000017',
    'img-j2', 'manual', null, '2回目のメモ') as r;
select is((select (r ->> 'already')::boolean from j2), true, '同じ JAN が購入予定にあれば already は true');
select is((select (r ->> 'item_id')::uuid from j2), (select (r ->> 'item_id')::uuid from j1), '同じ JAN なら今の購入予定を返す');
select is((select (r ->> 'edition_id')::uuid from j2), (select (r ->> 'edition_id')::uuid from j1), '同じ JAN なら今の版を返す');
select is((select (r ->> 'work_id')::uuid from j2), (select (r ->> 'work_id')::uuid from j1), '同じ JAN なら今の作品を返す');
select is((select count(*)::int from public.editions where jan = '4988888000017'), 1, '同じ JAN の版は増えない');
select is((select count(*)::int from public.works where title = '雪の森'), 1, '作品は増えない');
select is((select memo from public.wishlist_items where id = (select (r ->> 'item_id')::uuid from j1)), '最初のメモ', '今の購入予定のメモは変えない');

-- 既存の作品の別の版として入れても同じ
create temp table j3 as
  select public.add_wishlist_item(
    'a1000000-0000-0000-0000-000000000000', null, null, 'a0000002-0000-0000-0000-000000000000', null, '4988888000017',
    null, 'manual', null, '') as r;
select is((select (r ->> 'item_id')::uuid from j3), (select (r ->> 'item_id')::uuid from j1), '別の作品の版として入れても、同じ JAN なら今の購入予定を返す');
select is((select count(*)::int from public.editions where work_id = 'a1000000-0000-0000-0000-000000000000'), 1, '別の作品に版は増えない');

-- 同時に入れたときに重ならないよう、JAN ごとのロックを取る（トランザクションの終わりまで持つ）
select ok(
  exists (select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and granted),
  'JAN のある新しい版を入れるときは、JAN ごとのロックを取る');

-- 同じ JAN でも、購入予定にない版（1本だけある版）なら、今までどおり新しい版を作る
update public.editions set jan = '4988888000024' where id = 'a1e10000-0000-0000-0000-000000000000';
create temp table j4 as
  select public.add_wishlist_item(
    null, '別の作品', null, 'a0000002-0000-0000-0000-000000000000', null, '4988888000024',
    null, 'manual', null, '') as r;
select is((select (r ->> 'already')::boolean from j4), false, '購入予定にない版と同じ JAN なら already は false');
select isnt((select (r ->> 'edition_id')::uuid from j4), 'a1e10000-0000-0000-0000-000000000000'::uuid, '購入予定にない版と同じ JAN なら新しい版を作る');

-- ===== delete_wishlist_item：外す途中で版が別の作品へ移っても、移った先の作品を片付ける（#40） =====
-- ロックの前に読んだ作品と、削除のときの作品が違う場合を、購入予定を消すときに版を移すトリガーで作る
reset role;
insert into public.works (id, owner_id, title) values
  ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '移った先');
create temp table move_to as select 'a2000000-0000-0000-0000-000000000000'::uuid as work_id;
grant select on move_to to authenticated;
create function pg_temp.move_edition_on_delete() returns trigger language plpgsql as $f$
begin
  update public.editions set work_id = (select work_id from move_to) where id = old.edition_id;
  return old;
end
$f$;
create trigger move_edition_on_delete before delete on public.wishlist_items
  for each row execute function pg_temp.move_edition_on_delete();
set local role authenticated;
-- 移る前の作品は版を2つ持ち、移った先の作品は版を持たない
create temp table m1 as
  select public.add_wishlist_item(
    'a1000000-0000-0000-0000-000000000000', null, null, 'a0000002-0000-0000-0000-000000000000', null, null,
    null, 'manual', null, '') as r;
select is(public.delete_wishlist_item((select (r ->> 'item_id')::uuid from m1)), 'work', '移った先の作品に版がなくなれば work を返す');
select is((select count(*)::int from public.works where id = 'a2000000-0000-0000-0000-000000000000'), 0, '移った先の作品が版なしで残らない');
select is((select count(*)::int from public.works where id = 'a1000000-0000-0000-0000-000000000000'), 1, '移る前の作品は残る');

select * from finish();
rollback;
