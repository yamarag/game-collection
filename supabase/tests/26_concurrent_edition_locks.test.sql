-- supabase/tests/26_concurrent_edition_locks.test.sql
-- 版が同時に別の作品へ移ったときの、作品のロックの取り直し（イシュー #54・#79・#94）と、
-- 2つの作品をロックする順（イシュー #96）、「買った」で2つの版をロックする順（イシュー #104）
--
-- 同時に動く場面は、1つの接続では作れないので、dblink でほかの接続を開いて再現する。
-- ほかの接続からは、このテストのトランザクションの中の行が見えないので、材料は別の接続でコミットして作り、
-- 最後に利用者ごと消す（行は利用者の削除で ON DELETE CASCADE で消える）。
-- 利用者のメールは test-db-edition-locks-<uuid>@example.com。途中で止まって残ったものは、次の実行の始めに消す。
--
-- 接続の順番は、ロックを待っているのを pg_blocking_pids で確かめてから、先の接続をコミットして決める。
--   c1：先に版を移す（または消す）接続。トランザクションを開いたまま止めておく
--   c2：調べる関数を呼ぶ接続。c1 のロックを待つ
--   c3：デッドロックを確かめるときに、移った先の作品と版をロックする接続
-- 16 からは、c1 と c2 の両方で調べる関数を呼ぶ。c3 は、2つの関数を途中で止めて、同時に動いている状態を作る
--
-- dblink は、パスワードを使わない接続を一般の利用者に許さないので、Supabase の手元の既定のパスワード
-- （postgres。CI も同じ）で、テストが動いている接続と同じアドレスへつなぐ。
begin;
create extension if not exists dblink with schema extensions;
select plan(107);

-- ===== 道具 =====
create temp table k (name text primary key, id uuid not null default gen_random_uuid());
insert into pg_temp.k (name) select unnest(array[
  'U', 'P',
  'A1', 'B1', 'C1', 'E1', 'H1', 'G1',
  'A2', 'B2', 'E2',
  'A3', 'B3', 'E3', 'K3', 'H3',
  'A4', 'B4', 'E4', 'H4', 'c4',
  'A5', 'B5', 'E5', 'H5', 'w5',
  'A6', 'B6', 'E6', 'H6', 'c6',
  'A7', 'B7', 'E7', 'H7', 'w7',
  'A8', 'E8', 'c8',
  'A9', 'B9', 'E9', 'K9', 'w9',
  'A10', 'B10', 'E10', 'K10', 'c10',
  'A11', 'B11', 'E11', 'H11',
  'A12', 'B12', 'E12', 'K12', 'H12',
  'A13', 'E13', 'K13', 'c13',
  'A14', 'B14', 'E14', 'H14', 'w14',
  'A15', 'E15', 'c15', 'w15',
  'A16', 'B16', 'E16', 'K16', 'F16', 'H16',
  'A17', 'B17', 'E17', 'K17', 'F17', 'H17',
  'A18', 'B18', 'E18', 'K18', 'H18', 'G18', 'w18',
  'A19', 'B19', 'E19', 'K19', 'F19', 'H19', 'v19', 'w19',
  'A20', 'B20', 'E20', 'K20', 'H20', 'w20',
  'A21', 'B21', 'E21', 'F21', 'c21', 'd21', 'v21', 'w21',
  'A22', 'B22', 'E22', 'F22', 'c22', 'd22', 'v22', 'w22'
]);
-- 17・19 はロックの順を確かめるので、A の ID が B より小さくなるようにそろえる
update pg_temp.k a
  set id = case when a.name like 'A%' then least(a.id, b.id) else greatest(a.id, b.id) end
  from pg_temp.k b
  where a.name in ('A17', 'B17', 'A19', 'B19') and b.name = translate(a.name, 'AB', 'BA');
-- 22 は版のロックの順を確かめるので、E の ID が F より小さくなるようにそろえる
update pg_temp.k a
  set id = case when a.name like 'E%' then least(a.id, b.id) else greatest(a.id, b.id) end
  from pg_temp.k b
  where a.name in ('E22', 'F22') and b.name = translate(a.name, 'EF', 'FE');

-- {名前} を、その名前の ID の文字列リテラルに置き換える
create function pg_temp.sub(p_sql text) returns text language plpgsql as $f$
declare
  r record;
  v text := p_sql;
begin
  for r in select name, id from pg_temp.k loop
    v := replace(v, '{' || r.name || '}', quote_literal(r.id::text) || '::uuid');
  end loop;
  return v;
end
$f$;

create function pg_temp.id(p_name text) returns uuid language sql as $f$
  select id from pg_temp.k where name = p_name
$f$;

-- 同じデータベースへ、別の接続を開く。p_as_user なら、利用者 U として関数を呼べるようにする
create function pg_temp.open(p_conn text, p_as_user boolean) returns void language plpgsql as $f$
begin
  if inet_server_addr() is null then
    raise exception 'TCP で接続して走らせてください（dblink で同じアドレスへつなぐため）';
  end if;
  perform extensions.dblink_connect(p_conn, format(
    'host=%s port=%s dbname=%s user=postgres password=postgres',
    host(inet_server_addr()), inet_server_port(), current_database()));
  -- 直しの前の関数でデッドロックになっても止まらないよう、ロックの待ちに上限を付ける
  perform extensions.dblink_exec(p_conn, 'set lock_timeout = ''5s''');
  if p_as_user then
    perform extensions.dblink_exec(p_conn, 'set role authenticated');
    perform extensions.dblink_exec(p_conn, format('set request.jwt.claims = %L',
      json_build_object('sub', pg_temp.id('U'), 'role', 'authenticated')::text));
  end if;
end
$f$;

-- p_conn で実行して、終わるまで待つ。select は1列の結果を読み捨てる
create function pg_temp.exec(p_conn text, p_sql text) returns void language plpgsql as $f$
begin
  if p_sql ~* '^\s*select' then
    perform * from extensions.dblink(p_conn, pg_temp.sub(p_sql)) as t(r text);
  else
    perform extensions.dblink_exec(p_conn, pg_temp.sub(p_sql));
  end if;
end
$f$;

create function pg_temp.pid(p_conn text) returns int language sql as $f$
  select pid from extensions.dblink(p_conn, 'select pg_backend_pid()') as t(pid int)
$f$;

-- p_conn に問い合わせを送り、結果を待たずに戻る
create function pg_temp.send(p_conn text, p_sql text) returns void language plpgsql as $f$
begin
  perform extensions.dblink_send_query(p_conn, pg_temp.sub(p_sql));
end
$f$;

-- p_conn が p_by のロックを待つまで待つ（5秒まで）
create function pg_temp.wait_blocked(p_conn text, p_by text) returns boolean language plpgsql as $f$
declare
  v_pid int := pg_temp.pid_of(p_conn);
  v_by int := pg_temp.pid_of(p_by);
begin
  for i in 1..500 loop
    if v_by = any(pg_blocking_pids(v_pid)) then
      return true;
    end if;
    perform pg_sleep(0.01);
  end loop;
  return false;
end
$f$;

-- p_conn が、どれかの接続のロックを待つまで待つ（5秒まで）
create function pg_temp.wait_waiting(p_conn text) returns boolean language plpgsql as $f$
declare
  v_pid int := pg_temp.pid_of(p_conn);
begin
  for i in 1..500 loop
    if cardinality(pg_blocking_pids(v_pid)) > 0 then
      return true;
    end if;
    perform pg_sleep(0.01);
  end loop;
  return false;
end
$f$;

-- 送った問い合わせの結果（1つの値）。エラーなら 'error <SQLSTATE>'
create function pg_temp.result(p_conn text) returns text language plpgsql as $f$
declare
  v text;
  v_state text;
begin
  begin
    select r into v from extensions.dblink_get_result(p_conn) as t(r text);
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    v := 'error ' || v_state;
  end;
  -- 次の問い合わせの前に、空の結果を読み切る
  perform * from extensions.dblink_get_result(p_conn, false) as t(r text);
  return v;
end
$f$;

-- 送る前に、接続の pid を覚えておく（待っている間は問い合わせられないため）
create temp table pids (conn text primary key, pid int not null);
create function pg_temp.pid_of(p_conn text) returns int language sql as $f$
  select pid from pg_temp.pids where conn = p_conn
$f$;

-- 画像が利用者 U の行から参照されているか（24_cover_after_move_and_delete.test.sql と同じ表を見る）。
-- ほかの利用者（途中で止まった前の実行の材料など）の行は見ない
create function pg_temp.image_referenced(p_key text) returns boolean language plpgsql as $f$
declare
  v boolean;
begin
  select r into v from extensions.dblink('setup', format($q$
    select exists (select 1 from public.works where owner_id = %2$L and cover_image_key = %1$L)
        or exists (select 1 from public.editions where owner_id = %2$L and image_key = %1$L)
        or exists (select 1 from public.console_models where owner_id = %2$L and image_key = %1$L)
        or exists (select 1 from public.photos where owner_id = %2$L and image_key = %1$L)
  $q$, p_key, pg_temp.id('U'))) as t(r boolean);
  return v;
end
$f$;

-- コミットされた行を、別の接続（setup）から1つの値で読む
create function pg_temp.q(p_sql text) returns text language plpgsql as $f$
declare
  v text;
begin
  select r into v from extensions.dblink('setup', pg_temp.sub(p_sql)) as t(r text);
  return v;
end
$f$;

-- ===== 材料（setup の接続でコミットする） =====
select pg_temp.open('setup', false);
select pg_temp.exec('setup', $s$
  delete from auth.users
    where email like 'test-db-edition-locks-%@example.com' and created_at < now() - interval '1 hour';
$s$);
select pg_temp.exec('setup', format($s$
  insert into auth.users (id, email) values ({U}, %L);
  insert into public.platforms (id, owner_id, name, short_label, color, sort_order)
    values ({P}, {U}, 'Switch', 'NSW', 'red', 1);

  -- 1：版 E1 を A1→B1 へ移す間に、ほかの端末が E1 を C1 へ移す。B1 にはほかの版 H1 がある
  insert into public.works (id, owner_id, title, cover_image_key) values
    ({A1}, {U}, 'A1', 'i-e1'), ({B1}, {U}, 'B1', null), ({C1}, {U}, 'C1', null);
  insert into public.editions (id, owner_id, work_id, platform_id, image_key, created_at) values
    ({E1}, {U}, {A1}, {P}, 'i-e1', now()),
    ({H1}, {U}, {B1}, {P}, 'i-h1', now()),
    ({G1}, {U}, {C1}, {P}, null, now());

  -- 2：版 E2 を A2→B2 へ移す間に、ほかの端末が E2 を新しい作品として独立させる。B2 にほかの版はない
  insert into public.works (id, owner_id, title, cover_image_key) values
    ({A2}, {U}, 'A2', 'i-e2'), ({B2}, {U}, 'B2', null);
  insert into public.editions (id, owner_id, work_id, platform_id, image_key) values
    ({E2}, {U}, {A2}, {P}, 'i-e2');

  -- 3：版 E3 を A3→B3 へ移す間に、ほかの端末も E3 を B3 へ移そうとする。A3 にはほかの版 K3 がある
  insert into public.works (id, owner_id, title) values ({A3}, {U}, 'A3'), ({B3}, {U}, 'B3');
  insert into public.editions (id, owner_id, work_id, platform_id) values
    ({E3}, {U}, {A3}, {P}), ({K3}, {U}, {A3}, {P}), ({H3}, {U}, {B3}, {P});

  -- 4：版 E4 を A4→B4 へ移す間に、ほかの端末が E4 の1本 c4 を消す（デッドロックの確認）
  insert into public.works (id, owner_id, title, cover_image_key) values
    ({A4}, {U}, 'A4', 'i-e4'), ({B4}, {U}, 'B4', 'i-h4');
  insert into public.editions (id, owner_id, work_id, platform_id, image_key) values
    ({E4}, {U}, {A4}, {P}, 'i-e4'), ({H4}, {U}, {B4}, {P}, 'i-h4');
  insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
    ({c4}, {U}, {E4}, 'package', 3, true, true);

  -- 5：4 と同じ。1本の代わりに購入予定 w5 を外す
  insert into public.works (id, owner_id, title, cover_image_key) values
    ({A5}, {U}, 'A5', 'i-e5'), ({B5}, {U}, 'B5', 'i-h5');
  insert into public.editions (id, owner_id, work_id, platform_id, image_key) values
    ({E5}, {U}, {A5}, {P}, 'i-e5'), ({H5}, {U}, {B5}, {P}, 'i-h5');
  insert into public.wishlist_items (id, owner_id, edition_id) values ({w5}, {U}, {E5});

  -- 6：版 E6 を A6→B6 へ移す間に、ほかの端末が E6 の1本 c6 を消す。B6 の代表は移ってきた E6 の画像になる
  insert into public.works (id, owner_id, title, cover_image_key) values
    ({A6}, {U}, 'A6', 'i-e6'), ({B6}, {U}, 'B6', null);
  insert into public.editions (id, owner_id, work_id, platform_id, image_key) values
    ({E6}, {U}, {A6}, {P}, 'i-e6'), ({H6}, {U}, {B6}, {P}, 'i-h6');
  insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
    ({c6}, {U}, {E6}, 'package', 3, true, true);

  -- 7：6 と同じ。1本の代わりに購入予定 w7 を外す
  insert into public.works (id, owner_id, title, cover_image_key) values
    ({A7}, {U}, 'A7', 'i-e7'), ({B7}, {U}, 'B7', null);
  insert into public.editions (id, owner_id, work_id, platform_id, image_key) values
    ({E7}, {U}, {A7}, {P}, 'i-e7'), ({H7}, {U}, {B7}, {P}, 'i-h7');
  insert into public.wishlist_items (id, owner_id, edition_id) values ({w7}, {U}, {E7});

  -- 8：同じ1本 c8 を、2つの端末で同時に消す。A8 の版は E8 だけ、E8 の1本は c8 だけ
  insert into public.works (id, owner_id, title) values ({A8}, {U}, 'A8');
  insert into public.editions (id, owner_id, work_id, platform_id) values ({E8}, {U}, {A8}, {P});
  insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
    ({c8}, {U}, {E8}, 'package', 3, true, true);

  -- 9：版 E9 を A9→B9 へ移す間に、ほかの端末が E9 の購入予定 w9 を外す。B9 にほかの版はなく、A9 には K9 がある
  insert into public.works (id, owner_id, title) values ({A9}, {U}, 'A9'), ({B9}, {U}, 'B9');
  insert into public.editions (id, owner_id, work_id, platform_id) values
    ({E9}, {U}, {A9}, {P}), ({K9}, {U}, {A9}, {P});
  insert into public.wishlist_items (id, owner_id, edition_id) values ({w9}, {U}, {E9});

  -- 10：9 と同じ。購入予定の代わりに1本 c10 を消す
  insert into public.works (id, owner_id, title) values ({A10}, {U}, 'A10'), ({B10}, {U}, 'B10');
  insert into public.editions (id, owner_id, work_id, platform_id) values
    ({E10}, {U}, {A10}, {P}), ({K10}, {U}, {A10}, {P});
  insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
    ({c10}, {U}, {E10}, 'package', 3, true, true);

  -- 11：版 E11 を A11→B11 へ移す間に、ほかの端末が E11 を書き換える（デッドロックの確認）
  insert into public.works (id, owner_id, title, cover_image_key) values
    ({A11}, {U}, 'A11', 'i-e11'), ({B11}, {U}, 'B11', 'i-h11');
  insert into public.editions (id, owner_id, work_id, platform_id, image_key) values
    ({E11}, {U}, {A11}, {P}, 'i-e11'), ({H11}, {U}, {B11}, {P}, 'i-h11');

  -- 12：版 E12 を A12→B12 へ移す間に、ほかの端末が E12 の画像を変える。B12 の代表は移ってきた E12 の画像になる
  insert into public.works (id, owner_id, title, cover_image_key) values
    ({A12}, {U}, 'A12', 'i-e12'), ({B12}, {U}, 'B12', null);
  insert into public.editions (id, owner_id, work_id, platform_id, image_key) values
    ({E12}, {U}, {A12}, {P}, 'i-e12'), ({K12}, {U}, {A12}, {P}, 'i-k12'), ({H12}, {U}, {B12}, {P}, 'i-h12');

  -- 13：版 E13 の最後の1本 c13 を消す（版も消える）間に、ほかの端末が E13 を書き換える。A13 には K13 がある
  insert into public.works (id, owner_id, title) values ({A13}, {U}, 'A13');
  insert into public.editions (id, owner_id, work_id, platform_id) values
    ({E13}, {U}, {A13}, {P}), ({K13}, {U}, {A13}, {P});
  insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
    ({c13}, {U}, {E13}, 'package', 3, true, true);

  -- 14：版 E14 を A14→B14 へ移す間に、ほかの端末が E14 の購入予定 w14 を「買った」で登録する（デッドロックの確認）
  insert into public.works (id, owner_id, title, cover_image_key) values
    ({A14}, {U}, 'A14', 'i-e14'), ({B14}, {U}, 'B14', 'i-h14');
  insert into public.editions (id, owner_id, work_id, platform_id, image_key) values
    ({E14}, {U}, {A14}, {P}, 'i-e14'), ({H14}, {U}, {B14}, {P}, 'i-h14');
  insert into public.wishlist_items (id, owner_id, edition_id) values ({w14}, {U}, {E14});

  -- 15：購入予定 w15 を外す間に、ほかの端末が w15 を「買った」で登録する。E15 には1本 c15 があり、版は残る
  insert into public.works (id, owner_id, title) values ({A15}, {U}, 'A15');
  insert into public.editions (id, owner_id, work_id, platform_id) values ({E15}, {U}, {A15}, {P});
  insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
    ({c15}, {U}, {E15}, 'package', 3, true, true);
  insert into public.wishlist_items (id, owner_id, edition_id) values ({w15}, {U}, {E15});

  -- 16：版 E16 を A16→B16 へ、版 F16 を B16→A16 へ、同時に移す。どちらの作品にもほかの版がある
  insert into public.works (id, owner_id, title) values ({A16}, {U}, 'A16'), ({B16}, {U}, 'B16');
  insert into public.editions (id, owner_id, work_id, platform_id) values
    ({E16}, {U}, {A16}, {P}), ({K16}, {U}, {A16}, {P}), ({F16}, {U}, {B16}, {P}), ({H16}, {U}, {B16}, {P});

  -- 17：16 と同じ形。1つずつ移して、ロックの順を確かめる
  insert into public.works (id, owner_id, title) values ({A17}, {U}, 'A17'), ({B17}, {U}, 'B17');
  insert into public.editions (id, owner_id, work_id, platform_id) values
    ({E17}, {U}, {A17}, {P}), ({K17}, {U}, {A17}, {P}), ({F17}, {U}, {B17}, {P}), ({H17}, {U}, {B17}, {P});

  -- 18：B18 の版 E18 の購入予定 w18 を A18 の別の版として「買った」で登録する間に、ほかの端末が A18 の版 K18 を
  -- B18 へ移す。A18 の代表画像は空なので、登録する版の画像が代表になる
  insert into public.works (id, owner_id, title) values ({A18}, {U}, 'A18'), ({B18}, {U}, 'B18');
  insert into public.editions (id, owner_id, work_id, platform_id) values
    ({E18}, {U}, {B18}, {P}), ({H18}, {U}, {B18}, {P}), ({K18}, {U}, {A18}, {P}), ({G18}, {U}, {A18}, {P});
  insert into public.wishlist_items (id, owner_id, edition_id) values ({w18}, {U}, {E18});

  -- 19：購入予定 v19 は A19 の版 E19、w19 は B19 の版 F19 のもの。もう片方の作品へ1つずつ登録して、ロックの順を確かめる
  insert into public.works (id, owner_id, title) values ({A19}, {U}, 'A19'), ({B19}, {U}, 'B19');
  insert into public.editions (id, owner_id, work_id, platform_id) values
    ({E19}, {U}, {A19}, {P}), ({K19}, {U}, {A19}, {P}), ({F19}, {U}, {B19}, {P}), ({H19}, {U}, {B19}, {P});
  insert into public.wishlist_items (id, owner_id, edition_id) values ({v19}, {U}, {E19}), ({w19}, {U}, {F19});

  -- 20：版 E20 を A20→B20 へ移す間に、ほかの端末が E20 の購入予定 w20 を A20 の別の版として「買った」で登録する
  insert into public.works (id, owner_id, title) values ({A20}, {U}, 'A20'), ({B20}, {U}, 'B20');
  insert into public.editions (id, owner_id, work_id, platform_id) values
    ({E20}, {U}, {A20}, {P}), ({K20}, {U}, {A20}, {P}), ({H20}, {U}, {B20}, {P});
  insert into public.wishlist_items (id, owner_id, edition_id) values ({w20}, {U}, {E20});

  -- 21：購入予定 v21 は A21 の版 E21、w21 は B21 の版 F21 のもの。互いに相手の版へ、同時に「買った」で登録する。
  -- どちらの版にも1本（c21・d21）があるので、購入予定から外しても版は残る
  insert into public.works (id, owner_id, title) values ({A21}, {U}, 'A21'), ({B21}, {U}, 'B21');
  insert into public.editions (id, owner_id, work_id, platform_id) values
    ({E21}, {U}, {A21}, {P}), ({F21}, {U}, {B21}, {P});
  insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
    ({c21}, {U}, {E21}, 'package', 3, true, true), ({d21}, {U}, {F21}, 'package', 3, true, true);
  insert into public.wishlist_items (id, owner_id, edition_id) values ({v21}, {U}, {E21}), ({w21}, {U}, {F21});

  -- 22：21 と同じ形。相手の版へ1つずつ登録して、版のロックの順を確かめる
  insert into public.works (id, owner_id, title) values ({A22}, {U}, 'A22'), ({B22}, {U}, 'B22');
  insert into public.editions (id, owner_id, work_id, platform_id) values
    ({E22}, {U}, {A22}, {P}), ({F22}, {U}, {B22}, {P});
  insert into public.copies (id, owner_id, edition_id, format, condition, has_box, has_manual) values
    ({c22}, {U}, {E22}, 'package', 3, true, true), ({d22}, {U}, {F22}, 'package', 3, true, true);
  insert into public.wishlist_items (id, owner_id, edition_id) values ({v22}, {U}, {E22}), ({w22}, {U}, {F22});
$s$, 'test-db-edition-locks-' || pg_temp.id('U') || '@example.com'));

select pg_temp.open('c1', true);
select pg_temp.open('c2', true);
select pg_temp.open('c3', true);
insert into pg_temp.pids values ('c1', pg_temp.pid('c1')), ('c2', pg_temp.pid('c2')), ('c3', pg_temp.pid('c3'));

-- ===== 1：move_edition が、ロックを取った後の作品で確かめる =====
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.move_edition({E1}, {B1})');
select pg_temp.send('c2', 'select public.move_edition({E1}, {C1})::text');
select ok(pg_temp.wait_blocked('c2', 'c1'), '1：後の移動は、先の移動のロックを待つ');
select pg_temp.exec('c1', 'commit');
select is(pg_temp.result('c2'), pg_temp.id('C1')::text, '1：後の移動は、移した先の作品の ID を返す');
select is(pg_temp.q('select work_id::text from public.editions where id = {E1}'), pg_temp.id('C1')::text,
  '1：版は後の移動の先にある');
select is(pg_temp.q('select cover_image_key from public.works where id = {B1}'), 'i-h1',
  '1：版が実際にあった作品（先の移動の先）の代表を、残った版の画像に見直す');
select is(pg_temp.q('select cover_image_key from public.works where id = {C1}'), 'i-e1',
  '1：移した先の代表が空なら、移した版の画像を入れる');

-- ===== 2：元の作品が先の移動で空になって消えても、新しい作品として独立させられる =====
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.move_edition({E2}, {B2})');
select pg_temp.send('c2', 'select public.move_edition({E2}, null)::text');
select ok(pg_temp.wait_blocked('c2', 'c1'), '2：後の移動は、先の移動のロックを待つ');
select pg_temp.exec('c1', 'commit');
select isnt(pg_temp.result('c2'), 'error 23502', '2：後の移動はエラーにならない');
select is(pg_temp.q('select w.title from public.editions e join public.works w on w.id = e.work_id where e.id = {E2}'),
  'B2', '2：版は、版が実際にあった作品と同じタイトルの新しい作品にある');
select is(pg_temp.q('select count(*)::text from public.works where id = {B2}'), '0',
  '2：版が実際にあった作品は、空になったので消える');
select is(pg_temp.q('select w.cover_image_key from public.editions e join public.works w on w.id = e.work_id where e.id = {E2}'),
  'i-e2', '2：新しい作品の代表は、移した版の画像');

-- ===== 3：先の移動で同じ作品へ移っていたら、「今の作品へは移せない」 =====
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.move_edition({E3}, {B3})');
select pg_temp.send('c2', 'select public.move_edition({E3}, {B3})::text');
select ok(pg_temp.wait_blocked('c2', 'c1'), '3：後の移動は、先の移動のロックを待つ');
select pg_temp.exec('c1', 'commit');
select is(pg_temp.result('c2'), 'error 22023', '3：版はもう移した先にあるので、エラーにする');
select is(pg_temp.q('select count(*)::text from public.editions where work_id = {A3}'), '1',
  '3：元の作品の残りの版はそのまま');

-- ===== 4：delete_copy が、移った先の作品を版より先にロックする（デッドロックにならない） =====
-- c1 が E4 を B4 へ移す間に、c2 が c4 を消そうとして待つ。c1 がコミットした後、c3 が B4 をロックしてから E4 をロックする。
-- 直しの前は、c2 が E4 をロックしたまま B4 を待つので、c3 と互いに待ってデッドロックになる。
-- c3 の B4 のロックは FOR NO KEY UPDATE（c1 の版の付け替えが B4 に取る FOR KEY SHARE と両立する）。
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.move_edition({E4}, {B4})');
select pg_temp.exec('c3', 'begin');
select pg_temp.exec('c3', 'select 1 from public.works where id = {B4} for no key update');
select pg_temp.send('c2', 'select public.delete_copy({c4})');
select ok(pg_temp.wait_blocked('c2', 'c1'), '4：1本の削除は、移動のロックを待つ');
select pg_temp.exec('c1', 'commit');
select ok(pg_temp.wait_blocked('c2', 'c3'), '4：1本の削除は、移った先の作品のロックを待つ');
select pg_temp.send('c3', 'select id::text from public.editions where id = {E4} for update');
select is(pg_temp.result('c3'), pg_temp.id('E4')::text, '4：ほかの端末は、移った先の作品の次に版をロックできる');
select pg_temp.exec('c3', 'rollback');
select is(pg_temp.result('c2'), 'edition', '4：1本の削除はデッドロックにならず、版まで消す');
select is(pg_temp.q('select count(*)::text from public.editions where id = {E4}'), '0', '4：版は消えている');
select is(pg_temp.q('select cover_image_key from public.works where id = {B4}'), 'i-h4', '4：移った先の作品の代表はそのまま');

-- ===== 5：delete_wishlist_item も、移った先の作品を版より先にロックする =====
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.move_edition({E5}, {B5})');
select pg_temp.exec('c3', 'begin');
select pg_temp.exec('c3', 'select 1 from public.works where id = {B5} for no key update');
select pg_temp.send('c2', 'select public.delete_wishlist_item({w5})');
select ok(pg_temp.wait_blocked('c2', 'c1'), '5：購入予定を外すのは、移動のロックを待つ');
select pg_temp.exec('c1', 'commit');
select ok(pg_temp.wait_blocked('c2', 'c3'), '5：購入予定を外すのは、移った先の作品のロックを待つ');
select pg_temp.send('c3', 'select id::text from public.editions where id = {E5} for update');
select is(pg_temp.result('c3'), pg_temp.id('E5')::text, '5：ほかの端末は、移った先の作品の次に版をロックできる');
select pg_temp.exec('c3', 'rollback');
select is(pg_temp.result('c2'), 'edition', '5：購入予定を外すのはデッドロックにならず、版まで消す');

-- ===== 6：delete_copy が、移った先の作品の代表を見直す（#59 の見直しを崩さない） =====
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.move_edition({E6}, {B6})');
select pg_temp.send('c2', 'select public.delete_copy({c6})');
select ok(pg_temp.wait_blocked('c2', 'c1'), '6：1本の削除は、移動のロックを待つ');
select pg_temp.exec('c1', 'commit');
select is(pg_temp.result('c2'), 'edition', '6：移った先の作品にほかの版があれば edition を返す');
select is(pg_temp.q('select cover_image_key from public.works where id = {B6}'), 'i-h6',
  '6：移った先の作品の代表を、残った版の画像に見直す');
select is(pg_temp.image_referenced('i-e6'), false, '6：消えた版の画像は、どこからも参照されない');

-- ===== 7：delete_wishlist_item が、移った先の作品の代表を見直す（#62 の見直しを崩さない） =====
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.move_edition({E7}, {B7})');
select pg_temp.send('c2', 'select public.delete_wishlist_item({w7})');
select ok(pg_temp.wait_blocked('c2', 'c1'), '7：購入予定を外すのは、移動のロックを待つ');
select pg_temp.exec('c1', 'commit');
select is(pg_temp.result('c2'), 'edition', '7：移った先の作品にほかの版があれば edition を返す');
select is(pg_temp.q('select cover_image_key from public.works where id = {B7}'), 'i-h7',
  '7：移った先の作品の代表を、残った版の画像に見直す');
select is(pg_temp.image_referenced('i-e7'), false, '7：消えた版の画像は、どこからも参照されない');

-- ===== 9・10：移った先の作品に版がなくなれば、移った先の作品を消す（#40・#48 の片付けを崩さない） =====
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.move_edition({E9}, {B9})');
select pg_temp.send('c2', 'select public.delete_wishlist_item({w9})');
select ok(pg_temp.wait_blocked('c2', 'c1'), '9：購入予定を外すのは、移動のロックを待つ');
select pg_temp.exec('c1', 'commit');
select is(pg_temp.result('c2'), 'work', '9：移った先の作品に版がなくなれば work を返す');
select is(pg_temp.q('select count(*)::text from public.works where id = {B9}'), '0', '9：移った先の作品が版なしで残らない');
select is(pg_temp.q('select count(*)::text from public.works where id = {A9}'), '1', '9：移る前の作品は残る');

select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.move_edition({E10}, {B10})');
select pg_temp.send('c2', 'select public.delete_copy({c10})');
select ok(pg_temp.wait_blocked('c2', 'c1'), '10：1本の削除は、移動のロックを待つ');
select pg_temp.exec('c1', 'commit');
select is(pg_temp.result('c2'), 'work', '10：移った先の作品に版がなくなれば work を返す');
select is(pg_temp.q('select count(*)::text from public.works where id = {B10}'), '0', '10：移った先の作品が版なしで残らない');
select is(pg_temp.q('select count(*)::text from public.works where id = {A10}'), '1', '10：移る前の作品は残る');

-- ===== 8：delete_copy が、ロックを待つ間に消された1本を確かめ直す =====
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.delete_copy({c8})');
select pg_temp.send('c2', 'select public.delete_copy({c8})');
select ok(pg_temp.wait_blocked('c2', 'c1'), '8：後の削除は、先の削除のロックを待つ');
select pg_temp.exec('c1', 'commit');
select is(pg_temp.result('c2'), 'error P0002', '8：後の削除は、1本が見つからないエラーにする');

-- ===== 11：update_edition も、移った先の作品を版より先にロックする（#79） =====
-- 接続の動かし方は 4 と同じ。直しの前は、c2 が A11 と E11 をロックしたまま B11 を待ち、c3 とデッドロックになる
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.move_edition({E11}, {B11})');
select pg_temp.exec('c3', 'begin');
select pg_temp.exec('c3', 'select 1 from public.works where id = {B11} for no key update');
select pg_temp.send('c2', $s$select public.update_edition({E11}, {P}, '新しい名前', null, false, null, null)::text$s$);
select ok(pg_temp.wait_blocked('c2', 'c1'), '11：版の書き換えは、移動のロックを待つ');
select pg_temp.exec('c1', 'commit');
select ok(pg_temp.wait_blocked('c2', 'c3'), '11：版の書き換えは、移った先の作品のロックを待つ');
select pg_temp.send('c3', 'select id::text from public.editions where id = {E11} for update');
select is(pg_temp.result('c3'), pg_temp.id('E11')::text, '11：ほかの端末は、移った先の作品の次に版をロックできる');
select pg_temp.exec('c3', 'rollback');
select is(pg_temp.result('c2'), '', '11：版の書き換えはデッドロックにならない');
select is(pg_temp.q('select edition_name from public.editions where id = {E11}'), '新しい名前', '11：版は書き換わっている');
select is(pg_temp.q('select cover_image_key from public.works where id = {B11}'), 'i-h11', '11：移った先の作品の代表はそのまま');

-- ===== 12：update_edition が、移った先の作品の代表を決め直す（代表画像の決まりを崩さない） =====
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.move_edition({E12}, {B12})');
select pg_temp.send('c2', $s$select public.update_edition({E12}, {P}, null, null, true, 'i-n12', null)::text$s$);
select ok(pg_temp.wait_blocked('c2', 'c1'), '12：版の書き換えは、移動のロックを待つ');
select pg_temp.exec('c1', 'commit');
select is(pg_temp.result('c2'), '', '12：版の書き換えはエラーにならない');
select is(pg_temp.q('select cover_image_key from public.works where id = {B12}'), 'i-n12',
  '12：移った先の作品の代表だった版の画像を変えると、代表も新しい画像になる');
select is(pg_temp.q('select cover_image_key from public.works where id = {A12}'), 'i-k12', '12：移る前の作品の代表は変えない');

-- ===== 13：update_edition が、ロックを待つ間に版が消されていたら、見つからないエラーにする =====
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.delete_copy({c13})');
select pg_temp.send('c2', $s$select public.update_edition({E13}, {P}, '新しい名前', null, false, null, null)::text$s$);
select ok(pg_temp.wait_blocked('c2', 'c1'), '13：版の書き換えは、削除のロックを待つ');
select pg_temp.exec('c1', 'commit');
select is(pg_temp.result('c2'), 'error P0002', '13：版の書き換えは、版が見つからないエラーにする');

-- ===== 14：register_purchase も、移った先の作品を版より先にロックする（#94） =====
-- 接続の動かし方は 4 と同じ。直しの前は、c2 が E14 をロックしたまま、中で呼ぶ delete_wishlist_item が B14 を待ち、
-- c3 とデッドロックになる
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.move_edition({E14}, {B14})');
select pg_temp.exec('c3', 'begin');
select pg_temp.exec('c3', 'select 1 from public.works where id = {B14} for no key update');
select pg_temp.send('c2', $s$select public.register_purchase({w14}, null, null, {E14}, {P}, null, null, null,
  'manual', null, 'package', 3::smallint, true, true, '', '{}') ->> 'work_id'$s$);
select ok(pg_temp.wait_blocked('c2', 'c1'), '14：「買った」の登録は、移動のロックを待つ');
select pg_temp.exec('c1', 'commit');
select ok(pg_temp.wait_blocked('c2', 'c3'), '14：「買った」の登録は、移った先の作品のロックを待つ');
select pg_temp.send('c3', 'select id::text from public.editions where id = {E14} for update');
select is(pg_temp.result('c3'), pg_temp.id('E14')::text, '14：ほかの端末は、移った先の作品の次に版をロックできる');
select pg_temp.exec('c3', 'rollback');
select is(pg_temp.result('c2'), pg_temp.id('B14')::text, '14：「買った」の登録はデッドロックにならず、移った先の作品の ID を返す');
select is(pg_temp.q('select count(*)::text from public.copies where edition_id = {E14}'), '1', '14：1本が登録されている');
select is(pg_temp.q('select count(*)::text from public.wishlist_items where id = {w14}'), '0', '14：購入予定から外れている');
select is(pg_temp.q('select work_id::text from public.editions where id = {E14}'), pg_temp.id('B14')::text, '14：版は移った先の作品に残る');

-- ===== 15：register_purchase が、ロックを待つ間に購入予定が外されていたら、何も登録しない =====
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.delete_wishlist_item({w15})');
select pg_temp.send('c2', $s$select public.register_purchase({w15}, null, null, {E15}, {P}, null, null, null,
  'manual', null, 'package', 3::smallint, true, true, '', '{}') ->> 'work_id'$s$);
select ok(pg_temp.wait_blocked('c2', 'c1'), '15：「買った」の登録は、購入予定を外すロックを待つ');
select pg_temp.exec('c1', 'commit');
select is(pg_temp.result('c2'), 'error P0002', '15：「買った」の登録は、購入予定が見つからないエラーにする');
select is(pg_temp.q('select count(*)::text from public.copies where edition_id = {E15}'), '1', '15：1本は増えていない');

-- ===== 16：2つの作品の間で、版を同時に逆向きへ移す（#96） =====
-- c3 が両方の版をロックして、2つの移動を版のロックの前で止める。直しの前は、c1 が A16、c2 が B16 をロックして
-- 止まり、c3 が外すと、版の付け替えの外部キーの確認で互いに相手の作品を待ってデッドロックになる
select pg_temp.exec('c3', 'begin');
select pg_temp.exec('c3', 'select 1 from public.editions where id in ({E16}, {F16}) for update');
select pg_temp.send('c1', 'select public.move_edition({E16}, {B16})::text');
select ok(pg_temp.wait_waiting('c1'), '16：A から B への移動は、ロックを待つ');
select pg_temp.send('c2', 'select public.move_edition({F16}, {A16})::text');
select ok(pg_temp.wait_waiting('c2'), '16：B から A への移動は、ロックを待つ');
select pg_temp.exec('c3', 'rollback');
select is(pg_temp.result('c1'), pg_temp.id('B16')::text, '16：A から B への移動はデッドロックにならない');
select is(pg_temp.result('c2'), pg_temp.id('A16')::text, '16：B から A への移動はデッドロックにならない');
select is(pg_temp.q('select work_id::text from public.editions where id = {E16}'), pg_temp.id('B16')::text, '16：A の版は B にある');
select is(pg_temp.q('select work_id::text from public.editions where id = {F16}'), pg_temp.id('A16')::text, '16：B の版は A にある');

-- ===== 17：move_edition は、移す向きによらず、ID の小さい作品から順にロックする（#96） =====
-- c3 が ID の小さい A17 をロックしている間、移動は A17 を待つだけで、B17 はまだロックしていない。
-- B17 をロックしたまま待っていると、A17→B17 の順でロックする c3 とデッドロックになる
select pg_temp.exec('c3', 'begin');
select pg_temp.exec('c3', 'select 1 from public.works where id = {A17} for update');
select pg_temp.send('c1', 'select public.move_edition({F17}, {A17})::text');
select ok(pg_temp.wait_blocked('c1', 'c3'), '17：B から A への移動は、ID の小さい作品のロックを待つ');
select pg_temp.send('c3', 'select id::text from public.works where id = {B17} for update');
select is(pg_temp.result('c3'), pg_temp.id('B17')::text, '17：B から A への移動が待つ間、ほかの端末は ID の大きい作品をロックできる');
select pg_temp.exec('c3', 'rollback');
select is(pg_temp.result('c1'), pg_temp.id('A17')::text, '17：B から A への移動はデッドロックにならない');

select pg_temp.exec('c3', 'begin');
select pg_temp.exec('c3', 'select 1 from public.works where id = {A17} for update');
select pg_temp.send('c1', 'select public.move_edition({E17}, {B17})::text');
select ok(pg_temp.wait_blocked('c1', 'c3'), '17：A から B への移動は、ID の小さい作品のロックを待つ');
select pg_temp.send('c3', 'select id::text from public.works where id = {B17} for update');
select is(pg_temp.result('c3'), pg_temp.id('B17')::text, '17：A から B への移動が待つ間、ほかの端末は ID の大きい作品をロックできる');
select pg_temp.exec('c3', 'rollback');
select is(pg_temp.result('c1'), pg_temp.id('B17')::text, '17：A から B への移動はデッドロックにならない');

-- ===== 18：「買った」の登録と版の移動が、2つの作品を逆向きに使う（#96） =====
-- 止め方は 16 と同じ。直しの前は、c1 が B18、c2 が A18 をロックして止まり、c3 が外すと、c1 は版の追加で A18 を、
-- c2 は版の付け替えで B18 を待ってデッドロックになる
select pg_temp.exec('c3', 'begin');
select pg_temp.exec('c3', 'select 1 from public.editions where id in ({E18}, {K18}) for update');
select pg_temp.send('c1', $s$select public.register_purchase({w18}, {A18}, null, null, {P}, '別の版', null, 'i-n18',
  'manual', null, 'package', 3::smallint, true, true, '', '{}') ->> 'work_id'$s$);
select ok(pg_temp.wait_waiting('c1'), '18：「買った」の登録は、ロックを待つ');
select pg_temp.send('c2', 'select public.move_edition({K18}, {B18})::text');
select ok(pg_temp.wait_waiting('c2'), '18：版の移動は、ロックを待つ');
select pg_temp.exec('c3', 'rollback');
select is(pg_temp.result('c1'), pg_temp.id('A18')::text, '18：「買った」の登録はデッドロックにならない');
select is(pg_temp.result('c2'), pg_temp.id('B18')::text, '18：版の移動はデッドロックにならない');
select is(pg_temp.q('select count(*)::text from public.copies c join public.editions e on e.id = c.edition_id where e.work_id = {A18}'),
  '1', '18：1本が A の新しい版に登録されている');
select is(pg_temp.q('select cover_image_key from public.works where id = {A18}'), 'i-n18', '18：A の代表は、登録した版の画像になる');
select is(pg_temp.q('select count(*)::text from public.editions where id = {E18}'), '0', '18：1本もない購入予定の版は消える');
select is(pg_temp.q('select work_id::text from public.editions where id = {K18}'), pg_temp.id('B18')::text, '18：A の版は B に移っている');

-- ===== 19：register_purchase も、登録先の向きによらず、ID の小さい作品から順にロックする（#96） =====
-- 接続の動かし方は 17 と同じ
select pg_temp.exec('c3', 'begin');
select pg_temp.exec('c3', 'select 1 from public.works where id = {A19} for update');
select pg_temp.send('c1', $s$select public.register_purchase({w19}, {A19}, null, null, {P}, '別の版', null, null,
  'manual', null, 'package', 3::smallint, true, true, '', '{}') ->> 'work_id'$s$);
select ok(pg_temp.wait_blocked('c1', 'c3'), '19：B の購入予定を A へ登録するときは、ID の小さい作品のロックを待つ');
select pg_temp.send('c3', 'select id::text from public.works where id = {B19} for update');
select is(pg_temp.result('c3'), pg_temp.id('B19')::text, '19：B の購入予定を A へ登録を待たせる間、ほかの端末は ID の大きい作品をロックできる');
select pg_temp.exec('c3', 'rollback');
select is(pg_temp.result('c1'), pg_temp.id('A19')::text, '19：B の購入予定を A へ登録してもデッドロックにならない');

select pg_temp.exec('c3', 'begin');
select pg_temp.exec('c3', 'select 1 from public.works where id = {A19} for update');
select pg_temp.send('c1', $s$select public.register_purchase({v19}, {B19}, null, null, {P}, '別の版', null, null,
  'manual', null, 'package', 3::smallint, true, true, '', '{}') ->> 'work_id'$s$);
select ok(pg_temp.wait_blocked('c1', 'c3'), '19：A の購入予定を B へ登録するときは、ID の小さい作品のロックを待つ');
select pg_temp.send('c3', 'select id::text from public.works where id = {B19} for update');
select is(pg_temp.result('c3'), pg_temp.id('B19')::text, '19：A の購入予定を B へ登録を待たせる間、ほかの端末は ID の大きい作品をロックできる');
select pg_temp.exec('c3', 'rollback');
select is(pg_temp.result('c1'), pg_temp.id('B19')::text, '19：A の購入予定を B へ登録してもデッドロックにならない');

-- ===== 20：ロックを待つ間に購入予定の版が移っていたら、登録先の作品と一緒に取り直す（#94 の取り直しを崩さない） =====
select pg_temp.exec('c1', 'begin');
select pg_temp.exec('c1', 'select public.move_edition({E20}, {B20})');
select pg_temp.send('c2', $s$select public.register_purchase({w20}, {A20}, null, null, {P}, '別の版', null, null,
  'manual', null, 'package', 3::smallint, true, true, '', '{}') ->> 'work_id'$s$);
select ok(pg_temp.wait_blocked('c2', 'c1'), '20：「買った」の登録は、移動のロックを待つ');
select pg_temp.exec('c1', 'commit');
select is(pg_temp.result('c2'), pg_temp.id('A20')::text, '20：「買った」の登録は、選んだ作品の ID を返す');
select is(pg_temp.q('select count(*)::text from public.copies c join public.editions e on e.id = c.edition_id where e.work_id = {A20}'),
  '1', '20：1本が A の新しい版に登録されている');
select is(pg_temp.q('select count(*)::text from public.editions where work_id = {B20}'), '1', '20：移った先から、1本もない購入予定の版が消える');

-- ===== 21：「買った」で、2つの購入予定を互いに相手の版へ同時に登録する（#104） =====
-- c3 が両方の版をロックして、2つの登録を版のロックの前で止める（作品はそれぞれロックし終えている）。
-- 直しの前は、c1 が E21、c2 が F21 を FOR UPDATE でロックして止まり、c3 が外すと、1本の追加の外部キーの確認で
-- 互いに相手の版を待ってデッドロックになる
select pg_temp.exec('c3', 'begin');
select pg_temp.exec('c3', 'select 1 from public.editions where id in ({E21}, {F21}) for update');
select pg_temp.send('c1', $s$select public.register_purchase({v21}, null, null, {F21}, {P}, null, null, null,
  'manual', null, 'package', 3::smallint, true, true, '', '{}') ->> 'work_id'$s$);
select ok(pg_temp.wait_waiting('c1'), '21：E の購入予定を F へ登録するのは、ロックを待つ');
select pg_temp.send('c2', $s$select public.register_purchase({w21}, null, null, {E21}, {P}, null, null, null,
  'manual', null, 'package', 3::smallint, true, true, '', '{}') ->> 'work_id'$s$);
select ok(pg_temp.wait_waiting('c2'), '21：F の購入予定を E へ登録するのは、ロックを待つ');
select pg_temp.exec('c3', 'rollback');
select is(pg_temp.result('c1'), pg_temp.id('B21')::text, '21：E の購入予定を F へ登録してもデッドロックにならない');
select is(pg_temp.result('c2'), pg_temp.id('A21')::text, '21：F の購入予定を E へ登録してもデッドロックにならない');
select is(pg_temp.q('select count(*)::text from public.copies where edition_id = {E21}'), '2', '21：E に1本が足されている');
select is(pg_temp.q('select count(*)::text from public.copies where edition_id = {F21}'), '2', '21：F に1本が足されている');
select is(pg_temp.q('select count(*)::text from public.wishlist_items where id in ({v21}, {w21})'), '0',
  '21：2つとも購入予定から外れている');

-- ===== 22：register_purchase は、登録先の向きによらず、ID の小さい版から順にロックする（#104） =====
-- c3 が ID の小さい E22 をロックしている間、登録は E22 を待つだけで、F22 はまだロックしていない。
-- F22 をロックしたまま待っていると、E22→F22 の順でロックする c3 とデッドロックになる
select pg_temp.exec('c3', 'begin');
select pg_temp.exec('c3', 'select 1 from public.editions where id = {E22} for update');
select pg_temp.send('c1', $s$select public.register_purchase({w22}, null, null, {E22}, {P}, null, null, null,
  'manual', null, 'package', 3::smallint, true, true, '', '{}') ->> 'work_id'$s$);
select ok(pg_temp.wait_blocked('c1', 'c3'), '22：F の購入予定を E へ登録するときは、ID の小さい版のロックを待つ');
select pg_temp.send('c3', 'select id::text from public.editions where id = {F22} for update');
select is(pg_temp.result('c3'), pg_temp.id('F22')::text, '22：F の購入予定を E へ登録を待たせる間、ほかの端末は ID の大きい版をロックできる');
select pg_temp.exec('c3', 'rollback');
select is(pg_temp.result('c1'), pg_temp.id('A22')::text, '22：F の購入予定を E へ登録してもデッドロックにならない');

select pg_temp.exec('c3', 'begin');
select pg_temp.exec('c3', 'select 1 from public.editions where id = {E22} for update');
select pg_temp.send('c1', $s$select public.register_purchase({v22}, null, null, {F22}, {P}, null, null, null,
  'manual', null, 'package', 3::smallint, true, true, '', '{}') ->> 'work_id'$s$);
select ok(pg_temp.wait_blocked('c1', 'c3'), '22：E の購入予定を F へ登録するときは、ID の小さい版のロックを待つ');
select pg_temp.send('c3', 'select id::text from public.editions where id = {F22} for update');
select is(pg_temp.result('c3'), pg_temp.id('F22')::text, '22：E の購入予定を F へ登録を待たせる間、ほかの端末は ID の大きい版をロックできる');
select pg_temp.exec('c3', 'rollback');
select is(pg_temp.result('c1'), pg_temp.id('B22')::text, '22：E の購入予定を F へ登録してもデッドロックにならない');

-- ===== 後片付け：利用者ごと消す =====
select extensions.dblink_disconnect('c1');
select extensions.dblink_disconnect('c2');
select extensions.dblink_disconnect('c3');
select pg_temp.exec('setup', 'delete from auth.users where id = {U}');
select is(pg_temp.q('select count(*)::text from public.works where owner_id = {U}'), '0', '後片付け：材料は消えている');
select extensions.dblink_disconnect('setup');

select * from finish();
rollback;
