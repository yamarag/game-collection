-- 「買った」で2つの版を使うとき、版をロックする順をそろえる（イシュー #104）。
-- register_purchase（20261216140000_lock_works_in_order.sql）を置き換える。
-- 置き換え（create or replace）なので、実行の権限はそのまま引き継がれる。変えるのは版のロックの取り方だけで、
-- 作品を ID の順にロックすること（#96）、版が移っていたときの取り直し（#54・#94）、登録と購入予定の外し方は変えない。
--
-- これまでは、購入予定の版を FOR UPDATE でロックした後に、別の版（p_edition_id）へ1本を足す外部キーの確認で、
-- 登録先の版に FOR KEY SHARE を取っていた。2つの端末が、別々の作品の版 E と F の購入予定を互いに相手の版へ
-- 同時に登録すると（E の購入予定を F へ、F の購入予定を E へ）、互いに相手の版を待ってデッドロックになり、
-- 片方がエラー（40P01）になっていた。
--
-- 直し方：作品をロックした後、2つの版を ID の小さい順にロックする。購入予定の版はこれまでどおり FOR UPDATE、
-- 登録先の版は外部キーの確認と同じ FOR KEY SHARE にする（登録先から守りたいのは「版が消えないこと」だけで、
-- 同じ版へ同時に1本を足す処理どうしを待たせなくてよい）。版が移っていたときの取り直しの中で行うので、
-- 取り直すときは登録先の版のロックも一緒に外れる。
--
-- 登録先の版の作品はロックしない。登録先の版を使うのは1本の追加の外部キーの確認だけで、作品は変えないため。
-- ほかの関数は作品→版の順にロックし、版を持ったまま作品を待つことがないので、作品のロックを足さなくても
-- 待ち合いにならない。
-- 登録先の版がもうない（または他人の版の）ときは、ここでは何もロックせず、これまでどおり register_software で
-- P0002 になる。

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
  -- 別の版へ登録するときは、登録先の版も、1本の追加の外部キーの確認が取るのと同じ FOR KEY SHARE で、
  -- 作品の後にロックしておく。2つの版も ID の小さい順にロックする（互いに相手の版へ登録する端末と、
  -- 互いに相手の版を待たないように）。登録先の版が購入予定の版と同じなら、購入予定の版のロックだけでよい。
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
      if p_edition_id < v_edition_id then
        perform 1 from public.editions where id = p_edition_id for key share;
      end if;
      select work_id into v_locked_work_id from public.editions where id = v_edition_id for update;
      if not found then
        raise exception 'wishlist item not found' using errcode = 'P0002';
      end if;
      if v_locked_work_id <> v_work_id then
        raise exception 'edition moved while locking' using errcode = 'GC054';
      end if;
      if p_edition_id > v_edition_id then
        perform 1 from public.editions where id = p_edition_id for key share;
      end if;
      exit;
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
