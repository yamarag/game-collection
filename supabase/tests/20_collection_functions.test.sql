-- supabase/tests/20_collection_functions.test.sql
-- まとめて変える関数：delete_copy / delete_console_unit / add_edition / move_edition
begin;
select plan(49);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.test'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@example.test');

insert into public.platforms (id, owner_id, name, short_label, color, sort_order) values
  ('a0000001-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Switch', 'NSW', 'red', 1),
  ('b0000001-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Switch', 'NSW', 'red', 1);

-- 作品 W1（版 E1：2本 c1 c2、版 E2：1本 c3）、作品 W2（版 E3：1本 c4）、作品 W3（版 E4：1本 c5、購入予定に入っている）
-- 作品 W4（版 E5：1本 c6）、作品 W5（版 E6：1本 c7）
insert into public.works (id, owner_id, title) values
  ('a1000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'W1'),
  ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'W2'),
  ('a3000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'W3'),
  ('a4000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'W4'),
  ('a5000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'W5'),
  ('b1000000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'WB');
insert into public.editions (id, owner_id, work_id, platform_id) values
  ('a1e10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000'),
  ('a1e20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000'),
  ('a2e30000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a2000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000'),
  ('a3e40000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a3000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000'),
  ('a4e50000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a4000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000'),
  ('a5e60000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a5000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000'),
  ('b1e10000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b1000000-0000-0000-0000-000000000000', 'b0000001-0000-0000-0000-000000000000');
insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
  ('a1c10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1e10000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('a1c20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1e10000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('a1c30000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1e20000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('a2c40000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a2e30000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('a3c50000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a3e40000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('a4c60000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a4e50000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('a5c70000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a5e60000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('b1c10000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b1e10000-0000-0000-0000-000000000000', 'package', 3, true, true);
insert into public.wishlist_items (owner_id, edition_id) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a3e40000-0000-0000-0000-000000000000');

-- ゲーム機：機種 M1（2台 u1 u2）、機種 M2（1台 u3）、Bの機種 MB（1台）
insert into public.console_models (id, owner_id, platform_id) values
  ('a1b00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000001-0000-0000-0000-000000000000'),
  ('a2b00000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000001-0000-0000-0000-000000000000'),
  ('b1b00000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000001-0000-0000-0000-000000000000');
insert into public.console_units (id, owner_id, console_model_id, condition, has_box, has_manual, has_accessories) values
  ('a1d10000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1b00000-0000-0000-0000-000000000000', 3, true, true, true),
  ('a1d20000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a1b00000-0000-0000-0000-000000000000', 3, true, true, true),
  ('a2d30000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a2b00000-0000-0000-0000-000000000000', 3, true, true, true),
  ('b1d10000-0000-0000-0000-000000000000', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b1b00000-0000-0000-0000-000000000000', 3, true, true, true);

-- 版が1つだけの作品 W6（版 E7）・W7（版 E8）：移して元の作品が消えることの確認用
insert into public.works (id, owner_id, title) values
  ('a6000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'W6'),
  ('a7000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'W7');
insert into public.editions (id, owner_id, work_id, platform_id) values
  ('a6e70000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a6000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000'),
  ('a7e80000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a7000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000');

-- ===== 権限 =====
select function_privs_are('public', f.n, f.args, 'anon', array[]::text[], 'anon は実行できない: ' || f.n)
  from (values
    ('delete_copy', array['uuid']),
    ('delete_console_unit', array['uuid']),
    ('add_edition', array['uuid','uuid','text','text','text','smallint','boolean','boolean','text']),
    ('move_edition', array['uuid','uuid'])
  ) as f(n, args);

-- anon は 42501
set local role anon;
select throws_ok($$select public.delete_copy('a1c10000-0000-0000-0000-000000000000')$$, '42501', null::text, 'anon は delete_copy を呼べない');
reset role;

-- ===== 利用者Aとして =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}';

-- delete_copy
select is(public.delete_copy('a1c10000-0000-0000-0000-000000000000'), 'copy', '2本ある版の1本を消すと1本だけ消える');
select is((select count(*)::int from public.copies where edition_id = 'a1e10000-0000-0000-0000-000000000000'), 1, '版にもう1本残る');
select is(public.delete_copy('a1c30000-0000-0000-0000-000000000000'), 'edition', '版の最後の1本（作品に他の版あり）は版も消す');
select is((select count(*)::int from public.editions where id = 'a1e20000-0000-0000-0000-000000000000'), 0, '版が消えている');
select is((select count(*)::int from public.works where id = 'a1000000-0000-0000-0000-000000000000'), 1, '他の版がある作品は残る');
select is(public.delete_copy('a2c40000-0000-0000-0000-000000000000'), 'work', '作品の最後の1本は作品も消す');
select is((select count(*)::int from public.works where id = 'a2000000-0000-0000-0000-000000000000'), 0, '作品が消えている');
select is(public.delete_copy('a3c50000-0000-0000-0000-000000000000'), 'copy', '購入予定に入っている版の最後の1本は1本だけ消す');
select is(
  (select count(*)::int from public.editions e join public.works w on w.id = e.work_id
    where e.id = 'a3e40000-0000-0000-0000-000000000000'),
  1, '購入予定の版と作品は残る');
select is((select count(*)::int from public.wishlist_items where edition_id = 'a3e40000-0000-0000-0000-000000000000'), 1, '購入予定は残る');
select throws_ok($$select public.delete_copy('b1c10000-0000-0000-0000-000000000000')$$, 'P0002', null::text, '他人の1本は見つからない');
select throws_ok($$select public.delete_copy('00000000-0000-0000-0000-000000000000')$$, 'P0002', null::text, '存在しない1本は見つからない');

-- delete_console_unit
select is(public.delete_console_unit('a1d10000-0000-0000-0000-000000000000'), 'unit', '2台ある機種の1台を消すと1台だけ消える');
select is(public.delete_console_unit('a2d30000-0000-0000-0000-000000000000'), 'model', '機種の最後の1台は機種も消す');
select is((select count(*)::int from public.console_models where id = 'a2b00000-0000-0000-0000-000000000000'), 0, '機種が消えている');
select throws_ok($$select public.delete_console_unit('b1d10000-0000-0000-0000-000000000000')$$, 'P0002', null::text, '他人の1台は見つからない');

-- add_edition
select throws_ok(
  $$select public.add_edition('a4000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'x', null, 'package', null, null, null, '')$$,
  '23514', null::text, 'パッケージで状態なしは check で拒否');
select is((select count(*)::int from public.editions where work_id = 'a4000000-0000-0000-0000-000000000000'), 1, '拒否されたら版は増えない');
select lives_ok(
  $$select public.add_edition('a4000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', '限定版', '4902370551234'::text, 'package', 4::smallint, true, false, 'メモ')$$,
  '版と1本目を作れる');
select is(
  (select count(*)::int from public.copies c join public.editions e on e.id = c.edition_id
    where e.edition_name = '限定版' and c.condition = 4 and c.memo = 'メモ'),
  1, '版に1本目がついている');

-- move_edition
select is(
  public.move_edition('a4e50000-0000-0000-0000-000000000000', 'a5000000-0000-0000-0000-000000000000'),
  'a5000000-0000-0000-0000-000000000000'::uuid, '既存の作品へ移すと移し先のIDを返す');
select is((select work_id from public.editions where id = 'a4e50000-0000-0000-0000-000000000000'), 'a5000000-0000-0000-0000-000000000000'::uuid, '版が移っている');
select is((select count(*)::int from public.works where id = 'a4000000-0000-0000-0000-000000000000'), 1, '元の作品に版が残っていれば残る');
select set_config('test.new_work', public.move_edition('a5e60000-0000-0000-0000-000000000000', null)::text, true);
select is(
  (select title from public.works where id = current_setting('test.new_work')::uuid),
  'W5', 'null なら同じタイトルの新しい作品へ移す');
select is((select count(*)::int from public.works where id = 'a5000000-0000-0000-0000-000000000000'), 1, '版が残っている元の作品は残る');
select is(
  public.move_edition('a6e70000-0000-0000-0000-000000000000', 'a5000000-0000-0000-0000-000000000000'),
  'a5000000-0000-0000-0000-000000000000'::uuid, '版が1つだけの作品から既存の作品へ移す');
select is((select count(*)::int from public.works where id = 'a6000000-0000-0000-0000-000000000000'), 0, '版がなくなった元の作品は消える');
select set_config('test.split_work', public.move_edition('a7e80000-0000-0000-0000-000000000000', null)::text, true);
select is(
  (select title from public.works where id = current_setting('test.split_work')::uuid),
  'W7', 'null で移すと同じタイトルの新しい作品ができる');
select is((select count(*)::int from public.works where id = 'a7000000-0000-0000-0000-000000000000'), 0, 'null で移して版がなくなった元の作品は消える');
select throws_ok($$select public.move_edition('a4e50000-0000-0000-0000-000000000000', 'a5000000-0000-0000-0000-000000000000')$$, '22023', null::text, '今の作品へは移せない');
select throws_ok($$select public.move_edition('a4e50000-0000-0000-0000-000000000000', 'b1000000-0000-0000-0000-000000000000')$$, '23503', null::text, '他人の作品へは移せない');
select throws_ok($$select public.move_edition('b1e10000-0000-0000-0000-000000000000', null)$$, 'P0002', null::text, '他人の版は移せない');
select throws_ok(
  $$select public.add_edition('b1000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000', 'x', null, 'download', null, null, null, '')$$,
  '23503', null::text, '他人の作品へは版を足せない');
select throws_ok(
  $$select public.add_edition('a4000000-0000-0000-0000-000000000000', 'b0000001-0000-0000-0000-000000000000', 'x', null, 'download', null, null, null, '')$$,
  '23503', null::text, '他人の機種では版を足せない');

reset role;
select is((select count(*)::int from public.copies where id = 'b1c10000-0000-0000-0000-000000000000'), 1, 'Bの1本は残っている');
select is((select count(*)::int from public.console_units where id = 'b1d10000-0000-0000-0000-000000000000'), 1, 'Bの1台は残っている');
select is((select count(*)::int from public.editions where id = 'b1e10000-0000-0000-0000-000000000000' and work_id = 'b1000000-0000-0000-0000-000000000000'), 1, 'Bの版はBの作品に残っている');
select is((select count(*)::int from public.works where id = 'b1000000-0000-0000-0000-000000000000'), 1, 'Bの作品は残っている');

-- ===== delete_copy：消す途中で版が別の作品へ移っても、移った先の作品をロックする（#48） =====
-- 作品 W8（版 E9：1本 c9）、移った先の作品 W9（版 E10：1本 c10）。
-- ロックの前に読んだ作品と、版を消すときの作品が違う場合を、1本を消すときに版を W9 へ移すトリガーで作る。
-- 1つの接続では、ほかの端末の登録を確かめた後に割り込ませられないので、
-- 移った先の作品の行を FOR UPDATE でロックしていること（ほかの端末の版の追加はこの関数が終わるまで待つ）を
-- pgrowlocks で確かめる。版の追加の外部キーの確認が取る FOR KEY SHARE とは両立しない。
create extension if not exists pgrowlocks with schema extensions;
insert into public.works (id, owner_id, title) values
  ('a8000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'W8'),
  ('a9000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'W9');
insert into public.editions (id, owner_id, work_id, platform_id) values
  ('a8e90000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a8000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000'),
  ('a9ea0000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a9000000-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000');
insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
  ('a8c90000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a8e90000-0000-0000-0000-000000000000', 'package', 3, true, true),
  ('a9ca0000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a9ea0000-0000-0000-0000-000000000000', 'package', 3, true, true);
create function pg_temp.move_edition_on_copy_delete() returns trigger language plpgsql as $f$
begin
  update public.editions set work_id = 'a9000000-0000-0000-0000-000000000000' where id = old.edition_id;
  return old;
end
$f$;
create trigger move_edition_on_copy_delete before delete on public.copies
  for each row execute function pg_temp.move_edition_on_copy_delete();

set local role authenticated;
select is(public.delete_copy('a8c90000-0000-0000-0000-000000000000'), 'edition', '移った先の作品にほかの版があれば edition を返す');
reset role;
select is((select count(*)::int from public.editions where id = 'a8e90000-0000-0000-0000-000000000000'), 0, '移った版は消えている');
select is((select count(*)::int from public.works where id = 'a9000000-0000-0000-0000-000000000000'), 1, '移った先の作品は残る');
select is((select count(*)::int from public.editions where id = 'a9ea0000-0000-0000-0000-000000000000'), 1, '移った先の作品のほかの版は残る');
select is((select count(*)::int from public.copies where id = 'a9ca0000-0000-0000-0000-000000000000'), 1, '移った先の作品のほかの1本は残る');
select is(
  (select 'For Update' = any(l.modes)
     from extensions.pgrowlocks('public.works') l
     join public.works w on w.ctid = l.locked_row
     where w.id = 'a9000000-0000-0000-0000-000000000000'),
  true, '移った先の作品の行を FOR UPDATE でロックしている');

select * from finish();
rollback;
