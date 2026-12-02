-- supabase/tests/11_constraints.test.sql
-- CHECK制約とトリガー（JAN、形態、状態、写真）
begin;
select plan(35);

insert into auth.users (id, email) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.test');

-- id: ...01 platform, 02 work, 03 edition, 04 満杯のcopy(写真5枚), 05 model, 06 満杯のunit(写真5枚),
--     07 downloadのcopy, 08 写真1枚のcopy, 09 動かす写真
insert into public.platforms (id, owner_id, name, short_label, color, sort_order) values
  ('a0000001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Switch', 'NSW', 'red', 1);
insert into public.works (id, owner_id, title) values
  ('a0000002-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'work');
insert into public.editions (id, owner_id, work_id, platform_id) values
  ('a0000003-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000002-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000');
insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
  ('a0000004-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000003-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('a0000008-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000003-0000-0000-0000-000000000000', 'package', 3, true, true);
insert into public.copies (id, owner_id, edition_id, format) values
  ('a0000007-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000003-0000-0000-0000-000000000000', 'download');
insert into public.console_models (id, owner_id, platform_id) values
  ('a0000005-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000001-0000-0000-0000-000000000000');
insert into public.console_units (id, owner_id, console_model_id, condition, has_box, has_manual, has_accessories) values
  ('a0000006-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000005-0000-0000-0000-000000000000', 3, true, true, true);
insert into public.photos (owner_id, copy_id, image_key)
  select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000004-0000-0000-0000-000000000000', 'c' || g || '.jpg' from generate_series(1, 5) g;
insert into public.photos (owner_id, console_unit_id, image_key)
  select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000006-0000-0000-0000-000000000000', 'u' || g || '.jpg' from generate_series(1, 5) g;
insert into public.photos (id, owner_id, copy_id, image_key) values
  ('a0000009-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000008-0000-0000-0000-000000000000', 'm.jpg');

-- 以降は利用者Aとして実行（owner_idは既定値 auth.uid()）
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}';

-- JAN（editions）
select lives_ok($$ insert into public.editions(work_id, platform_id, jan) values ('a0000002-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', '0123456789012') $$, '先頭0の13桁JANは保存できる');
select lives_ok($$ insert into public.editions(work_id, platform_id, jan) values ('a0000002-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', '01234567') $$, '8桁JANは保存できる');
select throws_ok($$ insert into public.editions(work_id, platform_id, jan) values ('a0000002-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', '123456789012') $$, '23514', null::text, '12桁は拒否');
select throws_ok($$ insert into public.editions(work_id, platform_id, jan) values ('a0000002-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', '49012345678AB') $$, '23514', null::text, '英字は拒否');
select throws_ok($$ insert into public.editions(work_id, platform_id, source) values ('a0000002-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'amazon') $$, '23514', null::text, '不明な取得元は拒否');

-- JAN（console_models）
select lives_ok($$ insert into public.console_models(platform_id, jan) values ('a0000001-0000-0000-0000-000000000000', '0123456789012') $$, '本体型番にも先頭0の13桁JANを保存できる');
select throws_ok($$ insert into public.console_models(platform_id, jan) values ('a0000001-0000-0000-0000-000000000000', '49012345678AB') $$, '23514', null::text, '本体型番の英字JANは拒否');
select throws_ok($$ insert into public.console_models(platform_id, jan) values ('a0000001-0000-0000-0000-000000000000', '123456789012') $$, '23514', null::text, '本体型番の12桁JANは拒否');

-- 形態
select throws_ok($$ insert into public.copies(edition_id, format, condition) values ('a0000003-0000-0000-0000-000000000000', 'download', 3) $$, '23514', null::text, 'ダウンロード版に状態は入れられない');
select throws_ok($$ insert into public.copies(edition_id, format, has_box) values ('a0000003-0000-0000-0000-000000000000', 'download', true) $$, '23514', null::text, 'ダウンロード版に箱の有無は入れられない');
select throws_ok($$ insert into public.copies(edition_id, format) values ('a0000003-0000-0000-0000-000000000000', 'package') $$, '23514', null::text, 'パッケージ版は状態・箱・説明書が必須');
select throws_ok($$ insert into public.copies(edition_id, format, condition, has_box) values ('a0000003-0000-0000-0000-000000000000', 'package', 3, true) $$, '23514', null::text, 'パッケージ版は説明書の有無も必須');
select lives_ok($$ insert into public.copies(edition_id, format) values ('a0000003-0000-0000-0000-000000000000', 'download') $$, 'ダウンロード版は状態なしで保存できる');
select lives_ok($$ insert into public.copies(edition_id, format, condition, has_box, has_manual) values ('a0000003-0000-0000-0000-000000000000', 'package', 5, false, false) $$, 'パッケージ版は状態・箱・説明書つきで保存できる');
select throws_ok($$ insert into public.copies(edition_id, format, condition, has_box, has_manual) values ('a0000003-0000-0000-0000-000000000000', 'package', 6, true, true) $$, '23514', null::text, '状態6は拒否');
select throws_ok($$ insert into public.copies(edition_id, format, condition, has_box, has_manual) values ('a0000003-0000-0000-0000-000000000000', 'package', 0, true, true) $$, '23514', null::text, '状態0は拒否');
select throws_ok($$ insert into public.copies(edition_id, format) values ('a0000003-0000-0000-0000-000000000000', 'rental') $$, '23514', null::text, '不明な形態は拒否');

-- タイトル・機種の色
select throws_ok($$ insert into public.works(title) values ('   ') $$, '23514', null::text, '空白だけのタイトルは拒否');
select throws_ok($$ insert into public.works(title) values ('') $$, '23514', null::text, '空のタイトルは拒否');
select throws_ok($$ insert into public.platforms(name, short_label, color, sort_order) values ('PS5', 'PS5', 'pink', 2) $$, '23514', null::text, '不明な色は拒否');

-- 本体の状態
select lives_ok($$ insert into public.console_units(console_model_id, condition, has_box, has_manual, has_accessories) values ('a0000005-0000-0000-0000-000000000000', 1, false, false, false) $$, '本体の状態1は保存できる');
select throws_ok($$ insert into public.console_units(console_model_id, condition, has_box, has_manual, has_accessories) values ('a0000005-0000-0000-0000-000000000000', 0, true, true, true) $$, '23514', null::text, '本体の状態0は拒否');
select throws_ok($$ insert into public.console_units(console_model_id, condition, has_box, has_manual, has_accessories) values ('a0000005-0000-0000-0000-000000000000', 6, true, true, true) $$, '23514', null::text, '本体の状態6は拒否');

-- 写真：コピーか本体のどちらか一方だけ
select throws_ok($$ insert into public.photos(image_key) values ('x.jpg') $$, '23514', null::text, '付け先なしの写真は拒否');
select throws_ok($$ insert into public.photos(copy_id, console_unit_id, image_key) values ('a0000008-0000-0000-0000-000000000000', 'a0000006-0000-0000-0000-000000000000', 'x.jpg') $$, '23514', null::text, '両方に付く写真は拒否');
select lives_ok($$ insert into public.photos(copy_id, image_key) values ('a0000008-0000-0000-0000-000000000000', 'ok.jpg') $$, '写真は2枚目を付けられる');

-- 写真の上限（5枚）
select throws_ok($$ insert into public.photos(copy_id, image_key) values ('a0000004-0000-0000-0000-000000000000', 'six.jpg') $$, 'P0001', 'photo limit exceeded', 'copyの6枚目の写真は拒否');
select throws_ok($$ insert into public.photos(console_unit_id, image_key) values ('a0000006-0000-0000-0000-000000000000', 'six.jpg') $$, 'P0001', 'photo limit exceeded', '本体の6枚目の写真は拒否');
select throws_ok($$ update public.photos set copy_id = 'a0000004-0000-0000-0000-000000000000' where id = 'a0000009-0000-0000-0000-000000000000' $$, 'P0001', 'photo limit exceeded', '写真の付け替えで6枚目になるのも拒否');
select lives_ok($$ update public.photos set image_key = 'renamed.jpg' where copy_id = 'a0000004-0000-0000-0000-000000000000' $$, '満杯でも既存の写真の他の列は更新できる');

-- ダウンロード版に写真は付けられない
select throws_ok($$ insert into public.photos(copy_id, image_key) values ('a0000007-0000-0000-0000-000000000000', 'x.jpg') $$, 'P0001', 'download copies cannot have photos', 'ダウンロード版への写真は拒否');
select throws_ok($$ update public.photos set copy_id = 'a0000007-0000-0000-0000-000000000000' where id = 'a0000009-0000-0000-0000-000000000000' $$, 'P0001', 'download copies cannot have photos', '写真をダウンロード版へ付け替えるのも拒否');

-- 写真つきのcopyをダウンロード版に変えられない
select throws_ok($$ update public.copies set format = 'download', condition = null, has_box = null, has_manual = null where id = 'a0000008-0000-0000-0000-000000000000' $$, 'P0001', 'download copies cannot have photos', '写真つきのcopyはダウンロード版に変更できない');
select lives_ok($$ delete from public.photos where copy_id = 'a0000008-0000-0000-0000-000000000000' $$, '写真を消せる');
select lives_ok($$ update public.copies set format = 'download', condition = null, has_box = null, has_manual = null where id = 'a0000008-0000-0000-0000-000000000000' $$, '写真がなければダウンロード版に変更できる');

select * from finish();
rollback;
