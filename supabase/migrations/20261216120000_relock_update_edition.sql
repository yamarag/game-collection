-- update_edition の、版が同時に別の作品へ移ったときの、作品のロックの取り直し（イシュー #79）。
-- update_edition（20261208130000_image_editing_functions.sql）を置き換える。
-- 置き換え（create or replace）なので、実行の権限はそのまま引き継がれる。変えるのはロックの取り方だけで、代表画像の決まりは変えない。
--
-- これまでは、ロックを待つ間に版が別の作品へ移っていたら、前の作品と版をロックしたまま、移った先の作品をロックしていた。
-- いつもの「作品→版」と逆の順なので、同じ版を操作する端末とデッドロックになる。
-- move_edition・delete_copy・delete_wishlist_item（20261214110000_relock_moved_edition.sql、#54）と同じく、
-- サブトランザクション（begin … exception）を巻き戻して取ったロックを外し、今の作品→版の順で取り直す。

-- 版を書き換え、作品の代表画像を決め直す。
-- p_set_image が true のときだけ image_key を p_image_key（null なら外す）に変える。source・source_ref は変えない。
-- p_cover：true＝この版の画像を代表にする、false＝代表にしない、null＝指定なし。
-- 代表画像の決まり（old＝版の前の画像、new＝保存後の画像、cover＝作品の今の代表画像）。上から順に最初に当てはまるものを使う。
--   1. p_cover が true で new がある：cover を new にする
--   2. cover が old と同じ（この版が代表だった）で old がある：
--      new があり p_cover が false でない：new にする（追従）
--      それ以外：同じ作品のほかの版で画像があるもの（機種の並び順、同じなら版の作成順、それも同じなら版のIDで最初）の画像。
--      なければ、p_cover が false で new があれば new、それもなければ null
--   3. cover が null で new があり p_cover が false でない：new にする
--   4. それ以外：変えない
create or replace function public.update_edition(
  p_edition_id uuid,
  p_platform_id uuid,
  p_edition_name text,
  p_jan text,
  p_set_image boolean,
  p_image_key text,
  p_cover boolean
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_work_id uuid;
  v_locked_work_id uuid;
  v_old text;
  v_new text;
  v_cover text;
  v_other text;
begin
  -- 作品→版の順にロックし、ロックしてから版を読み直す。古い画像（v_old）は、ロックした後の版から読む。
  -- ロックを待つ間に版がほかの端末で別の作品へ移っていたら、ロックを外して、今の作品で取り直す
  -- （版をロックしたまま移った先の作品をロックすると、同じ版を操作する端末とデッドロックになる）
  loop
    select work_id into v_work_id from public.editions where id = p_edition_id;
    if not found then
      raise exception 'edition not found' using errcode = 'P0002';
    end if;
    begin
      select cover_image_key into v_cover
        from public.works where id = v_work_id for update;
      select work_id, image_key into v_locked_work_id, v_old
        from public.editions where id = p_edition_id for update;
      if not found then
        raise exception 'edition not found' using errcode = 'P0002';
      end if;
      exit when v_locked_work_id = v_work_id;
      raise exception 'edition moved while locking' using errcode = 'GC054';
    exception when sqlstate 'GC054' then
      -- サブトランザクションを巻き戻したので、このブロックで取ったロックは外れている
      null;
    end;
  end loop;

  if p_set_image then
    v_new := p_image_key;
    update public.editions
      set platform_id = p_platform_id, edition_name = p_edition_name, jan = p_jan, image_key = p_image_key
      where id = p_edition_id;
  else
    v_new := v_old;
    update public.editions
      set platform_id = p_platform_id, edition_name = p_edition_name, jan = p_jan
      where id = p_edition_id;
  end if;

  if p_cover is true and v_new is not null then
    v_cover := v_new;
  elsif v_old is not null and v_cover is not distinct from v_old then
    if v_new is not null and p_cover is distinct from false then
      v_cover := v_new;
    else
      select e.image_key into v_other
        from public.editions e
        join public.platforms p on p.id = e.platform_id
        where e.work_id = v_work_id and e.id <> p_edition_id and e.image_key is not null
        order by p.sort_order, e.created_at, e.id
        limit 1;
      v_cover := coalesce(v_other, case when p_cover is false then v_new end);
    end if;
  elsif v_cover is null and v_new is not null and p_cover is distinct from false then
    v_cover := v_new;
  else
    return;
  end if;

  update public.works set cover_image_key = v_cover where id = v_work_id;
end
$$;
