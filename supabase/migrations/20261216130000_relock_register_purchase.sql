-- register_purchase の、版が同時に別の作品へ移ったときの、作品のロックの取り直し（イシュー #94）。
-- register_purchase（20261207000000_wishlist_functions.sql）を置き換える。
-- 置き換え（create or replace）なので、実行の権限はそのまま引き継がれる。変えるのはロックの取り方だけ。
--
-- これまでは、ロックを待つ間に版が別の作品へ移っていても確かめ直さず、版をロックしたまま、
-- 中で呼ぶ delete_wishlist_item が移った先の作品をロックしていた。いつもの「作品→版」と逆の順なので、
-- 同じ版を操作する端末とデッドロックになる。
-- delete_wishlist_item など（20261214110000_relock_moved_edition.sql、#54）と同じく、サブトランザクション
-- （begin … exception）を巻き戻して取ったロックを外し、今の作品→版の順で取り直す。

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
begin
  -- 作品→版の順にロックする（delete_wishlist_item と同じ順と取り直し）。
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
