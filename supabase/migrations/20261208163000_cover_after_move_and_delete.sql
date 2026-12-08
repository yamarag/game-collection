-- 版の付け替えと最後の1本の削除のあとに、作品の代表画像を見直す（イシュー #59）。
-- move_edition（20261203000000_collection_functions.sql）と delete_copy（20261208120000_delete_copy_lock_moved_work.sql）を置き換える。
-- 置き換え（create or replace）なので、実行の権限はそのまま引き継がれる。
--
-- 代表画像の決まりは update_edition（20261208130000_image_editing_functions.sql）にそろえる。
--   - 作品の代表画像が、動いた版・消えた版の画像を指していたら、同じ作品のほかの版で画像があるもの
--     （機種の並び順、同じなら版の作成順、それも同じなら版のIDで最初）の画像にする。なければ null
--   - 移した先の作品の代表画像が空なら、移した版の画像を入れる（新しい作品として独立させたときも同じ）。
--     register_software・add_wishlist_item の「代表画像が空なら版の画像を入れる」と、update_edition の決まり 3 と同じ
-- 代表画像から外れた画像は、ほかの行から参照されていなければ、中継役の30日後の削除の対象になる。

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
  v_target_id uuid := p_target_work_id;
  v_image text;
  v_cover text;
  v_other text;
begin
  select work_id into v_old_work_id from public.editions where id = p_edition_id;
  if not found then
    raise exception 'edition not found' using errcode = 'P0002';
  end if;

  -- 元の作品→版の順にロックする（delete_copy と同じ順）。「版の追加」は作品に FOR KEY SHARE を取るので、
  -- 空の確認と作品の削除の間に入った版が ON DELETE CASCADE で一緒に消えるのを防げる。
  -- 元の作品の代表画像と版の画像は、ロックしてから読む。
  select cover_image_key into v_cover from public.works where id = v_old_work_id for update;
  select image_key into v_image from public.editions where id = p_edition_id for update;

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
  select work_id into v_work_id from public.editions where id = v_edition_id;

  -- 親の行を作品→版の順にロックする。ほかの接続の「子の追加」は外部キーの確認で親に
  -- FOR KEY SHARE を取るので、ここで FOR UPDATE を取ると、その追加はこの関数が終わるまで待つ。
  -- ロックなしだと、空の確認と削除の間に入った子が ON DELETE CASCADE で一緒に消えてしまう。
  perform 1 from public.works where id = v_work_id for update;
  perform 1 from public.editions where id = v_edition_id for update;
  v_locked_work_id := v_work_id;

  delete from public.copies where id = p_copy_id;

  if exists (select 1 from public.copies where edition_id = v_edition_id)
     or exists (select 1 from public.wishlist_items where edition_id = v_edition_id) then
    return 'copy';
  end if;

  -- 作品の ID は消すときに取り直す。ロックの前に読んだ作品から、間に版が別の作品へ移っていると、
  -- 移った先の作品が版なしで残るため。移っていたら、移った先の作品もロックしてから空かを確かめる
  -- （ロックなしだと、確かめた後にほかの端末が足した版と1本も ON DELETE CASCADE で消える）
  delete from public.editions where id = v_edition_id returning work_id, image_key into v_work_id, v_image;
  if v_work_id is distinct from v_locked_work_id then
    perform 1 from public.works where id = v_work_id for update;
  end if;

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
