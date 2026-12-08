-- delete_copy の直し（イシュー #48）。20261203000000_collection_functions.sql の関数を置き換える。
-- 置き換え（create or replace）なので、実行の権限はそのまま引き継がれる。
--
-- 版を消すときに取り直した作品の ID が、最初にロックした作品と違えば（間に版が別の作品へ移っていれば）、
-- その作品もロックしてから空かを確かめる（delete_wishlist_item の #40 の直しと同じ形）。

-- 1本を消す。版に1本もなく、購入予定もなければ版を消し、作品に版がなくなれば作品も消す。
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
  delete from public.editions where id = v_edition_id returning work_id into v_work_id;
  if v_work_id is distinct from v_locked_work_id then
    perform 1 from public.works where id = v_work_id for update;
  end if;

  if exists (select 1 from public.editions where work_id = v_work_id) then
    return 'edition';
  end if;

  delete from public.works where id = v_work_id;
  return 'work';
end
$$;
