-- まとめて変えるデータベースの関数：1本消す、1台消す、版と1本目を一緒に作る、版を別の作品へ移す
-- どれも security invoker：行レベルセキュリティの中で動き、他人の行は見えない。
-- Postgres は新しい関数の実行権を public に付ける（既定の権限の整理では外れない）ので、明示的に外す。

-- 1本を消す。消した中で一番大きいものを返す：'copy'、'edition'、'work'
-- 版に1本もなくなり、その版が購入予定に入っていなければ版も消し、作品に版がなくなれば作品も消す。
create function public.delete_copy(p_copy_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_edition_id uuid;
  v_work_id uuid;
begin
  select edition_id into v_edition_id from public.copies where id = p_copy_id;
  if not found then
    raise exception 'copy not found' using errcode = 'P0002';
  end if;
  select work_id into v_work_id from public.editions where id = v_edition_id;

  -- 親の行を作品→版の順にロックする。ほかの接続の「子の追加」は外部キーの確認で親に
  -- FOR KEY SHARE を取るので、ここで FOR UPDATE を取ると、その追加はこの関数が終わるまで待つ。
  -- ロックなしだと、空の確認と削除の間に入った子が ON DELETE CASCADE で一緒に消えてしまう。
  perform 1 from public.works where id = v_work_id for update;
  perform 1 from public.editions where id = v_edition_id for update;

  delete from public.copies where id = p_copy_id;

  if exists (select 1 from public.copies where edition_id = v_edition_id)
     or exists (select 1 from public.wishlist_items where edition_id = v_edition_id) then
    return 'copy';
  end if;

  delete from public.editions where id = v_edition_id returning work_id into v_work_id;

  if exists (select 1 from public.editions where work_id = v_work_id) then
    return 'edition';
  end if;

  delete from public.works where id = v_work_id;
  return 'work';
end
$$;

-- 1台を消す。機種の情報に1台もなくなれば機種も消す。返す値：'unit' か 'model'
create function public.delete_console_unit(p_unit_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_model_id uuid;
begin
  select console_model_id into v_model_id from public.console_units where id = p_unit_id;
  if not found then
    raise exception 'console unit not found' using errcode = 'P0002';
  end if;

  -- 機種の行をロックする。「1台の追加」は外部キーの確認で機種に FOR KEY SHARE を取るので、
  -- 空の確認と機種の削除の間に入った1台が ON DELETE CASCADE で一緒に消えるのを防げる。
  perform 1 from public.console_models where id = v_model_id for update;

  delete from public.console_units where id = p_unit_id;

  if exists (select 1 from public.console_units where console_model_id = v_model_id) then
    return 'unit';
  end if;

  delete from public.console_models where id = v_model_id;
  return 'model';
end
$$;

-- 版と1本目を一緒に作り、版のIDを返す。1本目が check で拒否されたら版も残らない（関数は1つのトランザクション）
create function public.add_edition(
  p_work_id uuid,
  p_platform_id uuid,
  p_edition_name text,
  p_jan text,
  p_format text,
  p_condition smallint,
  p_has_box boolean,
  p_has_manual boolean,
  p_memo text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_edition_id uuid;
begin
  insert into public.editions (work_id, platform_id, edition_name, jan)
    values (p_work_id, p_platform_id, p_edition_name, p_jan)
    returning id into v_edition_id;

  insert into public.copies (edition_id, format, condition, has_box, has_manual, memo)
    values (v_edition_id, p_format, p_condition, p_has_box, p_has_manual, coalesce(p_memo, ''));

  return v_edition_id;
end
$$;

-- 版を別の作品へ移し、移し先の作品のIDを返す。
-- p_target_work_id が null なら、元の作品と同じタイトルの作品を新しく作って移す。
-- 元の作品に版がなくなれば元の作品を消す。他人の作品へは所有者トリガーが 23503 で拒否する。
create function public.move_edition(p_edition_id uuid, p_target_work_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old_work_id uuid;
  v_target_id uuid := p_target_work_id;
begin
  select work_id into v_old_work_id from public.editions where id = p_edition_id;
  if not found then
    raise exception 'edition not found' using errcode = 'P0002';
  end if;

  -- 元の作品→版の順にロックする（delete_copy と同じ順）。「版の追加」は作品に FOR KEY SHARE を取るので、
  -- 空の確認と作品の削除の間に入った版が ON DELETE CASCADE で一緒に消えるのを防げる。
  perform 1 from public.works where id = v_old_work_id for update;
  perform 1 from public.editions where id = p_edition_id for update;

  if v_target_id is not distinct from v_old_work_id then
    raise exception 'edition is already in the target work' using errcode = '22023';
  end if;

  if v_target_id is null then
    insert into public.works (title)
      select title from public.works where id = v_old_work_id
      returning id into v_target_id;
  end if;

  update public.editions set work_id = v_target_id where id = p_edition_id;

  if not exists (select 1 from public.editions where work_id = v_old_work_id) then
    delete from public.works where id = v_old_work_id;
  end if;

  return v_target_id;
end
$$;

revoke execute on function public.delete_copy(uuid) from public, anon;
revoke execute on function public.delete_console_unit(uuid) from public, anon;
revoke execute on function public.add_edition(uuid, uuid, text, text, text, smallint, boolean, boolean, text) from public, anon;
revoke execute on function public.move_edition(uuid, uuid) from public, anon;
grant execute on function public.delete_copy(uuid) to authenticated;
grant execute on function public.delete_console_unit(uuid) to authenticated;
grant execute on function public.add_edition(uuid, uuid, text, text, text, smallint, boolean, boolean, text) to authenticated;
grant execute on function public.move_edition(uuid, uuid) to authenticated;
