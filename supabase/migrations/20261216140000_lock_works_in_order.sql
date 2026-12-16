-- 2つの作品を使う関数で、作品をロックする順をそろえる（イシュー #96）。
-- move_edition（20261214110000_relock_moved_edition.sql）と
-- register_purchase（20261216130000_relock_register_purchase.sql）を置き換える。
-- 置き換え（create or replace）なので、実行の権限はそのまま引き継がれる。変えるのはロックの取り方だけで、
-- 版が移っていたときの取り直し（#54・#94）と代表画像の見直しは変えない。
--
-- これまでは、版が今ある作品と版をロックした後に、移す先（登録先）の作品を外部キーの確認でロックしていた。
-- 2つの端末が作品 A と B を逆向きに使うと（A の版を B へ、B の版を A へ）、互いに相手の作品を待って
-- デッドロックになり、片方がエラー（40P01）になっていた。
--
-- 直し方：はじめに、使う作品を両方とも ID の小さい順にロックし、その後で版をロックする。
-- 2つの作品を使う関数を足すときも、この順にする。
--
-- 移す先（登録先）のロックは FOR UPDATE にせず、外部キーの確認と同じ FOR KEY SHARE にする。
-- 移す先から守りたいのは「作品が消えないこと」だけで、同じ作品へ同時に版を足す処理どうしを待たせなくてよい。
-- 後で代表画像を入れるときは行のロックが強くなる（FOR NO KEY UPDATE）が、FOR KEY SHARE どうしとは両立し、
-- その時には使う作品と版を全部ロックし終えているので、待ち合いにならない。
-- 移す先がもうない（または他人の作品の）ときは、ここでは何もロックせず、これまでどおり版の追加・付け替えで 23503 になる。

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
  -- 移す先の作品も、版の付け替えの外部キーの確認が取るのと同じ FOR KEY SHARE で、ここでロックしておく。
  -- 2つの作品は ID の小さい順にロックする（逆向きに移す端末と、互いに相手の作品を待たないように）。
  -- ロックを待つ間に版がほかの端末で別の作品へ移っていたら、ロックを外して、今の作品で取り直す
  loop
    select work_id into v_old_work_id from public.editions where id = p_edition_id;
    if not found then
      raise exception 'edition not found' using errcode = 'P0002';
    end if;
    begin
      if v_target_id < v_old_work_id then
        perform 1 from public.works where id = v_target_id for key share;
      end if;
      select cover_image_key into v_cover from public.works where id = v_old_work_id for update;
      if v_target_id > v_old_work_id then
        perform 1 from public.works where id = v_target_id for key share;
      end if;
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

-- 「買った」：購入予定を確かめてから register_software で1本を登録し、購入予定から外す。
-- 引数は p_wishlist_item_id の後に register_software と同じもの。戻り値も register_software と同じ。
-- 別の版として登録したときは、購入予定の版は1本もなければ消える（作品は新しい版があるので残る）。
-- 1本を足す前に、delete_wishlist_item と同じ作品→版の順でロックする。先に1本を足すと、外部キーの
-- 確認で版にロックを取った後で作品のロックを待つことになり、同じ版を外す処理と重なるとデッドロックになる。
create or replace function public.register_purchase(
  p_wishlist_item_id uuid,
  p_work_id uuid,
  p_title text,
  p_edition_id uuid,
  p_platform_id uuid,
  p_edition_name text,
  p_jan text,
  p_image_key text,
  p_source text,
  p_source_ref text,
  p_format text,
  p_condition smallint,
  p_has_box boolean,
  p_has_manual boolean,
  p_memo text,
  p_photo_keys text[]
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
  v_edition_id uuid;
  v_work_id uuid;
  v_locked_work_id uuid;
  -- 購入予定の版の作品のほかに使う作品。版を選んだとき（p_work_id を使わない）と、新しい作品を作るときは null
  v_target_id uuid := case when p_edition_id is null then p_work_id end;
begin
  -- 作品→版の順にロックする（delete_wishlist_item と同じ順と取り直し）。
  -- 登録先の作品も、版の追加の外部キーの確認が取るのと同じ FOR KEY SHARE で、ここでロックしておく。
  -- 2つの作品は ID の小さい順にロックする（move_edition と同じ順）。
  -- ロックを待つ間に版がほかの端末で別の作品へ移っていたら、ロックを外して、今の作品で取り直す。
  -- ここで今の作品と版をロックしておくので、最後に呼ぶ delete_wishlist_item は、版をロックしたまま
  -- ほかの作品のロックを待つことがない。版が消えていれば、購入予定も一緒に消えている
  loop
    select i.edition_id, e.work_id into v_edition_id, v_work_id
      from public.wishlist_items i join public.editions e on e.id = i.edition_id
      where i.id = p_wishlist_item_id;
    if not found then
      raise exception 'wishlist item not found' using errcode = 'P0002';
    end if;
    begin
      if v_target_id < v_work_id then
        perform 1 from public.works where id = v_target_id for key share;
      end if;
      perform 1 from public.works where id = v_work_id for update;
      if v_target_id > v_work_id then
        perform 1 from public.works where id = v_target_id for key share;
      end if;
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

  -- ロックを待つ間に外されていたら、何も登録しない
  perform 1 from public.wishlist_items where id = p_wishlist_item_id;
  if not found then
    raise exception 'wishlist item not found' using errcode = 'P0002';
  end if;

  v_result := public.register_software(
    p_work_id, p_title, p_edition_id, p_platform_id, p_edition_name, p_jan, p_image_key,
    p_source, p_source_ref, p_format, p_condition, p_has_box, p_has_manual, p_memo, p_photo_keys);

  perform public.delete_wishlist_item(p_wishlist_item_id);
  return v_result;
end
$$;
