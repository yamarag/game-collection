-- 版が同時に別の作品へ移ったときの、作品のロックの取り直し（イシュー #54）。
-- move_edition・delete_copy（20261208163000_cover_after_move_and_delete.sql）と
-- delete_wishlist_item（20261214000000_cover_after_wishlist_delete.sql）を置き換える。
-- 置き換え（create or replace）なので、実行の権限はそのまま引き継がれる。代表画像の見直し（#59・#62）は変えない。
--
-- 3つの関数は、版の作品の ID をロックなしで読んでから、作品→版の順にロックする。読んだ後・ロックの前に、
-- ほかの端末の move_edition で版が別の作品へ移ると、ロックした作品と版の作品が食い違う。
-- これまでは、move_edition は食い違ったまま進み、削除の関数は版をロックしたまま移った先の作品をロックしていた
-- （いつもの「作品→版」と逆の順なので、同じ版を移す端末とデッドロックになる）。
--
-- 直し方：版をロックした後に版の作品の ID を読み直し、ロックした作品と違えば、サブトランザクション
-- （begin … exception）を巻き戻して取ったロックを外し、今の作品→版の順で取り直す。
-- エラーにして画面で読み直してもらう形にしなかったのは、利用者から見れば、ほかの端末の移動を待って
-- 移った後の状態で続ければ済むことだから（取り直しはデータベースの中で終わり、画面は変えなくてよい）。
-- 取り直しは、ロックを待つ間にほかの端末の移動がコミットされたときだけ起こるので、繰り返しはそのたびに
-- 進んだ状態から始まる。update_edition（20261208130000_image_editing_functions.sql）の取り直しと同じく、回数の上限は付けない。
--
-- ロックの後は、版の作品が変わらない（版を FOR UPDATE でロックしているので、ほかの端末は版を動かせない）。
-- そのため、削除の関数で「版を消すときに作品の ID を取り直し、違えば移った先をロックする」形（#40・#48）は外す。
--
-- 削除の関数は、ロックを待つ間に消す行（1本・購入予定）がほかの端末で消されていたら、見つからないエラー（P0002）にする。
-- 画面はこのエラーを「ほかの画面で消された可能性があります」と出して読み直す（src/collection/api.ts の NotFoundError）。

-- 版を別の作品へ移す。p_target_work_id が null なら、同じタイトルの新しい作品を作って移す。
-- 元の作品に版がなくなれば元の作品を消す。返す値：移した先の作品の ID
create or replace function public.move_edition(p_edition_id uuid, p_target_work_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old_work_id uuid;
  v_locked_work_id uuid;
  v_target_id uuid := p_target_work_id;
  v_image text;
  v_cover text;
  v_other text;
begin
  -- 元の作品→版の順にロックする（delete_copy と同じ順）。「版の追加」は作品に FOR KEY SHARE を取るので、
  -- 空の確認と作品の削除の間に入った版が ON DELETE CASCADE で一緒に消えるのを防げる。
  -- 元の作品の代表画像と版の画像は、ロックしてから読む。
  -- ロックを待つ間に版がほかの端末で別の作品へ移っていたら、ロックを外して、今の作品で取り直す
  loop
    select work_id into v_old_work_id from public.editions where id = p_edition_id;
    if not found then
      raise exception 'edition not found' using errcode = 'P0002';
    end if;
    begin
      select cover_image_key into v_cover from public.works where id = v_old_work_id for update;
      select work_id, image_key into v_locked_work_id, v_image
        from public.editions where id = p_edition_id for update;
      if not found then
        raise exception 'edition not found' using errcode = 'P0002';
      end if;
      exit when v_locked_work_id = v_old_work_id;
      raise exception 'edition moved while locking' using errcode = 'GC054';
    exception when sqlstate 'GC054' then
      -- サブトランザクションを巻き戻したので、このブロックで取ったロックは外れている
      null;
    end;
  end loop;

  if v_target_id is not distinct from v_old_work_id then
    raise exception 'edition is already in the target work' using errcode = '22023';
  end if;

  if v_target_id is null then
    insert into public.works (title)
      select title from public.works where id = v_old_work_id
      returning id into v_target_id;
  end if;

  update public.editions set work_id = v_target_id where id = p_edition_id;

  -- 移した先の代表画像が空なら、移した版の画像を入れる。行のロックを待った後の値で確かめるよう、条件付きの更新にする
  if v_image is not null then
    update public.works set cover_image_key = v_image
      where id = v_target_id and cover_image_key is null;
  end if;

  if not exists (select 1 from public.editions where work_id = v_old_work_id) then
    delete from public.works where id = v_old_work_id;
  elsif v_image is not null and v_cover = v_image then
    -- 移した版が元の作品の代表だった：残った版の画像に見直す
    select e.image_key into v_other
      from public.editions e
      join public.platforms p on p.id = e.platform_id
      where e.work_id = v_old_work_id and e.image_key is not null
      order by p.sort_order, e.created_at, e.id
      limit 1;
    update public.works set cover_image_key = v_other where id = v_old_work_id;
  end if;

  return v_target_id;
end
$$;

-- 1本を消す。版に1本もなく、購入予定もなければ版を消し、作品に版がなくなれば作品も消す。
-- 版を消して作品が残るとき、消えた版が代表だったら、残った版の画像に見直す。
-- 返す値：消した中で一番大きいもの（'copy'、'edition'、'work'）
create or replace function public.delete_copy(p_copy_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_edition_id uuid;
  v_work_id uuid;
  v_locked_work_id uuid;
  v_image text;
  v_cover text;
  v_other text;
begin
  select edition_id into v_edition_id from public.copies where id = p_copy_id;
  if not found then
    raise exception 'copy not found' using errcode = 'P0002';
  end if;

  -- 親の行を作品→版の順にロックする。ほかの接続の「子の追加」は外部キーの確認で親に
  -- FOR KEY SHARE を取るので、ここで FOR UPDATE を取ると、その追加はこの関数が終わるまで待つ。
  -- ロックなしだと、空の確認と削除の間に入った子が ON DELETE CASCADE で一緒に消えてしまう。
  -- ロックを待つ間に版がほかの端末で別の作品へ移っていたら、ロックを外して、今の作品で取り直す
  -- （版をロックしたまま移った先の作品をロックすると、同じ版を移す端末とデッドロックになる）。
  -- 版が消えていれば、1本も一緒に消えている
  loop
    select work_id into v_work_id from public.editions where id = v_edition_id;
    if not found then
      raise exception 'copy not found' using errcode = 'P0002';
    end if;
    begin
      perform 1 from public.works where id = v_work_id for update;
      select work_id into v_locked_work_id from public.editions where id = v_edition_id for update;
      if not found then
        raise exception 'copy not found' using errcode = 'P0002';
      end if;
      exit when v_locked_work_id = v_work_id;
      raise exception 'edition moved while locking' using errcode = 'GC054';
    exception when sqlstate 'GC054' then
      -- サブトランザクションを巻き戻したので、このブロックで取ったロックは外れている
      null;
    end;
  end loop;

  -- ロックを待つ間に、ほかの画面で消されていないか確かめ直す
  delete from public.copies where id = p_copy_id;
  if not found then
    raise exception 'copy not found' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.copies where edition_id = v_edition_id)
     or exists (select 1 from public.wishlist_items where edition_id = v_edition_id) then
    return 'copy';
  end if;

  delete from public.editions where id = v_edition_id returning image_key into v_image;

  if exists (select 1 from public.editions where work_id = v_work_id) then
    -- 消えた版が代表だった：残った版の画像に見直す（作品の行は上でロック済み）
    select cover_image_key into v_cover from public.works where id = v_work_id;
    if v_image is not null and v_cover = v_image then
      select e.image_key into v_other
        from public.editions e
        join public.platforms p on p.id = e.platform_id
        where e.work_id = v_work_id and e.image_key is not null
        order by p.sort_order, e.created_at, e.id
        limit 1;
      update public.works set cover_image_key = v_other where id = v_work_id;
    end if;
    return 'edition';
  end if;

  delete from public.works where id = v_work_id;
  return 'work';
end
$$;

-- 購入予定から外す。消した中で一番大きいものを返す：'item'、'edition'、'work'
-- 版に1本もなく、ほかの購入予定もなければ版を消し、作品に版がなくなれば作品も消す（delete_copy と同じ考え方）。
-- 版を消して作品が残るとき、消えた版が代表だったら、残った版の画像に見直す。
create or replace function public.delete_wishlist_item(p_item_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_edition_id uuid;
  v_work_id uuid;
  v_locked_work_id uuid;
  v_image text;
  v_cover text;
  v_other text;
begin
  select edition_id into v_edition_id from public.wishlist_items where id = p_item_id;
  if not found then
    raise exception 'wishlist item not found' using errcode = 'P0002';
  end if;

  -- 親の行を作品→版の順にロックする（delete_copy と同じ順と取り直し）。空の確認と削除の間に入った子が
  -- ON DELETE CASCADE で一緒に消えるのを防ぐ。版が消えていれば、購入予定も一緒に消えている
  loop
    select work_id into v_work_id from public.editions where id = v_edition_id;
    if not found then
      raise exception 'wishlist item not found' using errcode = 'P0002';
    end if;
    begin
      perform 1 from public.works where id = v_work_id for update;
      select work_id into v_locked_work_id from public.editions where id = v_edition_id for update;
      if not found then
        raise exception 'wishlist item not found' using errcode = 'P0002';
      end if;
      exit when v_locked_work_id = v_work_id;
      raise exception 'edition moved while locking' using errcode = 'GC054';
    exception when sqlstate 'GC054' then
      -- サブトランザクションを巻き戻したので、このブロックで取ったロックは外れている
      null;
    end;
  end loop;

  -- ロックを待つ間に、ほかの画面で外されたり「買った」で登録されたりしていないか確かめ直す
  delete from public.wishlist_items where id = p_item_id;
  if not found then
    raise exception 'wishlist item not found' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.copies where edition_id = v_edition_id)
     or exists (select 1 from public.wishlist_items where edition_id = v_edition_id) then
    return 'item';
  end if;

  delete from public.editions where id = v_edition_id returning image_key into v_image;

  if exists (select 1 from public.editions where work_id = v_work_id) then
    -- 消えた版が代表だった：残った版の画像に見直す（作品の行は上でロック済み）
    select cover_image_key into v_cover from public.works where id = v_work_id;
    if v_image is not null and v_cover = v_image then
      select e.image_key into v_other
        from public.editions e
        join public.platforms p on p.id = e.platform_id
        where e.work_id = v_work_id and e.image_key is not null
        order by p.sort_order, e.created_at, e.id
        limit 1;
      update public.works set cover_image_key = v_other where id = v_work_id;
    end if;
    return 'edition';
  end if;

  delete from public.works where id = v_work_id;
  return 'work';
end
$$;
