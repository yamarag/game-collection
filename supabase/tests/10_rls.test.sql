-- supabase/tests/10_rls.test.sql
-- 行レベルセキュリティ：anonは全拒否、Aは自分の行だけ、他人の行の参照も拒否
begin;
select plan(111);

-- 利用者AとB（postgres権限で作成）
insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.test'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@example.test');

-- 各利用者に1行ずつ（id先頭: 1=platform 2=work 3=edition 4=copy 5=model 6=unit 7=photo 8=wishlist）
insert into public.platforms (id, owner_id, name, short_label, color, sort_order) values
  ('a0000001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Switch', 'NSW', 'red', 1),
  ('b0000001-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Switch', 'NSW', 'red', 1);

insert into public.works (id, owner_id, title) values
  ('a0000002-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'work A'),
  ('b0000002-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'work B');
insert into public.editions (id, owner_id, work_id, platform_id) values
  ('a0000003-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000002-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000'),
  ('b0000003-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000002-0000-0000-0000-000000000000', 'b0000001-0000-0000-0000-000000000000');
insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
  ('a0000004-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000003-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('b0000004-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000003-0000-0000-0000-000000000000', 'package', 3, true, true);
insert into public.copies (id, owner_id, edition_id, format) values
  ('b0000009-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000003-0000-0000-0000-000000000000', 'download');
insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
  ('b000000a-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000003-0000-0000-0000-000000000000', 'package', 3, true, true);
insert into public.photos (owner_id, copy_id, image_key)
  select 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b000000a-0000-0000-0000-000000000000', 'f' || g || '.jpg' from generate_series(1, 5) g;
insert into public.console_models (id, owner_id, platform_id) values
  ('a0000005-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000001-0000-0000-0000-000000000000'),
  ('b0000005-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000001-0000-0000-0000-000000000000');
insert into public.console_units (id, owner_id, console_model_id, condition, has_box, has_manual, has_accessories) values
  ('a0000006-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000005-0000-0000-0000-000000000000', 3, true, true, true),
  ('b0000006-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000005-0000-0000-0000-000000000000', 3, true, true, true);
insert into public.photos (id, owner_id, copy_id, image_key) values
  ('a0000007-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000004-0000-0000-0000-000000000000', 'a/1.jpg'),
  ('b0000007-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000004-0000-0000-0000-000000000000', 'b/1.jpg');
insert into public.wishlist_items (id, owner_id, edition_id) values
  ('a0000008-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000003-0000-0000-0000-000000000000'),
  ('b0000008-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000003-0000-0000-0000-000000000000');
insert into public.user_settings (owner_id) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');

-- ===== 権限：TRUNCATEなどを持たない =====
select table_privs_are('public', t, 'authenticated', array['SELECT','INSERT','UPDATE','DELETE'], 'authenticated の権限は CRUD のみ: ' || t)
  from unnest(array['platforms','works','editions','copies','console_models','console_units','photos','wishlist_items','user_settings']) t;
select table_privs_are('public', t, 'anon', array[]::text[], 'anon は権限なし: ' || t)
  from unnest(array['platforms','works','editions','copies','console_models','console_units','photos','wishlist_items','user_settings']) t;

-- ===== 未ログイン（anon）：全表で select/insert/update/delete すべて拒否 =====
set local role anon;
select throws_ok(format('select * from public.%I', t), '42501', null::text, 'anon select 拒否: ' || t)
  from unnest(array['platforms','works','editions','copies','console_models','console_units','photos','wishlist_items','user_settings']) t;
select throws_ok(format('insert into public.%I default values', t), '42501', null::text, 'anon insert 拒否: ' || t)
  from unnest(array['platforms','works','editions','copies','console_models','console_units','photos','wishlist_items','user_settings']) t;
select throws_ok(format('update public.%I set owner_id = owner_id', t), '42501', null::text, 'anon update 拒否: ' || t)
  from unnest(array['platforms','works','editions','copies','console_models','console_units','photos','wishlist_items','user_settings']) t;
select throws_ok(format('delete from public.%I', t), '42501', null::text, 'anon delete 拒否: ' || t)
  from unnest(array['platforms','works','editions','copies','console_models','console_units','photos','wishlist_items','user_settings']) t;

-- ===== 利用者A =====
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}';

select results_eq(format('select count(*) from public.%I', t), array[1::bigint], 'Aは自分の1件だけ見える: ' || t)
  from unnest(array['platforms','works','editions','copies','console_models','console_units','photos','wishlist_items','user_settings']) t;

-- AはBとして挿入できない（参照先はBの行にして、行レベルセキュリティだけを確かめる）
select throws_ok($$ insert into public.platforms(owner_id, name, short_label, color, sort_order) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'x', 'x', 'red', 1) $$, '42501', null::text, 'AはBとして platforms に挿入できない');
select throws_ok($$ insert into public.works(owner_id, title) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'x') $$, '42501', null::text, 'AはBとして works に挿入できない');
select throws_ok($$ insert into public.editions(owner_id, work_id, platform_id) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000002-0000-0000-0000-000000000000', 'b0000001-0000-0000-0000-000000000000') $$, '42501', null::text, 'AはBとして editions に挿入できない');
select throws_ok($$ insert into public.copies(owner_id, edition_id, format) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000003-0000-0000-0000-000000000000', 'download') $$, '42501', null::text, 'AはBとして copies に挿入できない');
select throws_ok($$ insert into public.console_models(owner_id, platform_id) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000001-0000-0000-0000-000000000000') $$, '42501', null::text, 'AはBとして console_models に挿入できない');
select throws_ok($$ insert into public.console_units(owner_id, console_model_id, condition, has_box, has_manual, has_accessories) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000005-0000-0000-0000-000000000000', 3, true, true, true) $$, '42501', null::text, 'AはBとして console_units に挿入できない');
select throws_ok($$ insert into public.photos(owner_id, copy_id, image_key) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000004-0000-0000-0000-000000000000', 'x.jpg') $$, '42501', null::text, 'AはBとして photos に挿入できない');
select throws_ok($$ insert into public.wishlist_items(owner_id, edition_id) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000003-0000-0000-0000-000000000000') $$, '42501', null::text, 'AはBとして wishlist_items に挿入できない');
select throws_ok($$ insert into public.user_settings(owner_id) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') $$, '42501', null::text, 'AはBとして user_settings に挿入できない');

-- AはBの行を更新・削除できない（0件）
select is_empty(format('update public.%I set owner_id = owner_id where owner_id = %L returning owner_id', t, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 'AはBの行を更新できない: ' || t)
  from unnest(array['platforms','works','editions','copies','console_models','console_units','photos','wishlist_items','user_settings']) t;
select is_empty(format('delete from public.%I where owner_id = %L returning owner_id', t, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 'AはBの行を削除できない: ' || t)
  from unnest(array['platforms','works','editions','copies','console_models','console_units','photos','wishlist_items','user_settings']) t;

-- 他人の行を参照する外部キーは、挿入も更新も拒否（owner_idは自分）
select throws_ok($$ insert into public.editions(work_id, platform_id) values ('b0000002-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000') $$, '23503', null::text, '他人の作品は参照できない');
select throws_ok($$ insert into public.editions(work_id, platform_id) values ('a0000002-0000-0000-0000-000000000000', 'b0000001-0000-0000-0000-000000000000') $$, '23503', null::text, '他人の機種は参照できない');
select throws_ok($$ insert into public.copies(edition_id, format, condition, has_box, has_manual) values ('b0000003-0000-0000-0000-000000000000', 'package', 3, true, true) $$, '23503', null::text, '他人の版は copies から参照できない');
select throws_ok($$ insert into public.console_models(platform_id) values ('b0000001-0000-0000-0000-000000000000') $$, '23503', null::text, '他人の機種は console_models から参照できない');
select throws_ok($$ insert into public.console_units(console_model_id, condition, has_box, has_manual, has_accessories) values ('b0000005-0000-0000-0000-000000000000', 3, true, true, true) $$, '23503', null::text, '他人の本体型番は参照できない');
select throws_ok($$ insert into public.photos(copy_id, image_key) values ('b0000004-0000-0000-0000-000000000000', 'x.jpg') $$, '23503', null::text, '他人の copy には写真を付けられない');
select throws_ok($$ insert into public.photos(console_unit_id, image_key) values ('b0000006-0000-0000-0000-000000000000', 'x.jpg') $$, '23503', null::text, '他人の本体には写真を付けられない');
select throws_ok($$ insert into public.wishlist_items(edition_id) values ('b0000003-0000-0000-0000-000000000000') $$, '23503', null::text, '他人の版は wishlist から参照できない');

select throws_ok($$ update public.editions set work_id = 'b0000002-0000-0000-0000-000000000000' where id = 'a0000003-0000-0000-0000-000000000000' $$, '23503', null::text, '更新で他人の作品へ付け替えられない');
select throws_ok($$ update public.editions set platform_id = 'b0000001-0000-0000-0000-000000000000' where id = 'a0000003-0000-0000-0000-000000000000' $$, '23503', null::text, '更新で他人の機種へ付け替えられない');
select throws_ok($$ update public.copies set edition_id = 'b0000003-0000-0000-0000-000000000000' where id = 'a0000004-0000-0000-0000-000000000000' $$, '23503', null::text, '更新で copies を他人の版へ付け替えられない');
select throws_ok($$ update public.console_models set platform_id = 'b0000001-0000-0000-0000-000000000000' where id = 'a0000005-0000-0000-0000-000000000000' $$, '23503', null::text, '更新で console_models を他人の機種へ付け替えられない');
select throws_ok($$ update public.console_units set console_model_id = 'b0000005-0000-0000-0000-000000000000' where id = 'a0000006-0000-0000-0000-000000000000' $$, '23503', null::text, '更新で console_units を他人の型番へ付け替えられない');
select throws_ok($$ update public.photos set copy_id = 'b0000004-0000-0000-0000-000000000000' where id = 'a0000007-0000-0000-0000-000000000000' $$, '23503', null::text, '更新で写真を他人の copy へ付け替えられない');
select throws_ok($$ update public.photos set copy_id = null, console_unit_id = 'b0000006-0000-0000-0000-000000000000' where id = 'a0000007-0000-0000-0000-000000000000' $$, '23503', null::text, '更新で写真を他人の本体へ付け替えられない');
select throws_ok($$ update public.wishlist_items set edition_id = 'b0000003-0000-0000-0000-000000000000' where id = 'a0000008-0000-0000-0000-000000000000' $$, '23503', null::text, '更新で wishlist を他人の版へ付け替えられない');

-- 所有者の確認が写真ルールより先に動く（他人のcopyの状態や満杯かどうかを漏らさない）
select throws_ok($$ insert into public.photos(copy_id, image_key) values ('b0000009-0000-0000-0000-000000000000', 'x.jpg') $$, '23503', 'owner mismatch: photos.copy_id must reference own rows', '他人のダウンロード版copyでも owner mismatch');
select throws_ok($$ insert into public.photos(copy_id, image_key) values ('b000000a-0000-0000-0000-000000000000', 'x.jpg') $$, '23503', 'owner mismatch: photos.copy_id must reference own rows', '他人の満杯のcopyでも owner mismatch');

-- 存在しない参照先も拒否
select throws_ok($$ insert into public.editions(work_id, platform_id) values ('99999999-9999-9999-9999-999999999999', 'a0000001-0000-0000-0000-000000000000') $$, '23503', null::text, '存在しない作品は参照できない');

-- 自分の行は普通に追加できる
select lives_ok($$ insert into public.works(title) values ('new') $$, 'Aは自分の works に追加できる');

-- Bの行は無傷
reset role;
select is((select count(*) from public.works where owner_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 1::bigint, 'Bの works は残っている');

select * from finish();
rollback;
