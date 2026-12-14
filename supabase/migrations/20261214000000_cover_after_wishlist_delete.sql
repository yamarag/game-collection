-- 購入予定を外して版が消えたあとに、作品の代表画像を見直す（イシュー #62）。
-- delete_wishlist_item（20261208000000_wishlist_fixes.sql）を置き換える。
-- 置き換え（create or replace）なので、実行の権限はそのまま引き継がれる。
--
-- 代表画像の決まりは delete_copy（20261208163000_cover_after_move_and_delete.sql、#59）と同じ：
--   版を消して作品が残るとき、作品の代表画像が消えた版の画像を指していたら、同じ作品のほかの版で
--   画像があるもの（機種の並び順、同じなら版の作成順、それも同じなら版のIDで最初）の画像にする。なければ null
-- 代表画像から外れた画像は、ほかの行から参照されていなければ、中継役の30日後の削除の対象になる。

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
  select work_id into v_work_id from public.editions where id = v_edition_id;

  -- 親の行を作品→版の順にロックする（delete_copy と同じ順）。空の確認と削除の間に入った子が
  -- ON DELETE CASCADE で一緒に消えるのを防ぐ。
  perform 1 from public.works where id = v_work_id for update;
  perform 1 from public.editions where id = v_edition_id for update;
  v_locked_work_id := v_work_id;

  -- ロックを待つ間に、ほかの画面で外されたり「買った」で登録されたりしていないか確かめ直す
  perform 1 from public.wishlist_items where id = p_item_id;
  if not found then
    raise exception 'wishlist item not found' using errcode = 'P0002';
  end if;

  delete from public.wishlist_items where id = p_item_id;

  if exists (select 1 from public.copies where edition_id = v_edition_id)
     or exists (select 1 from public.wishlist_items where edition_id = v_edition_id) then
    return 'item';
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
