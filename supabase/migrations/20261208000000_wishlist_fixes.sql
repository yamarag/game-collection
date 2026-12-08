-- 購入予定の関数の小さな直し（イシュー #40）。20261207000000_wishlist_functions.sql の関数を置き換える。
-- 置き換え（create or replace）なので、実行の権限はそのまま引き継がれる。
--
-- add_wishlist_item：版を指定せずに入れるとき（新しい作品・既存の作品の新しい版）、同じ JAN の版が
--   もう購入予定にあれば、新しい版を作らず今の行を already = true で返す。同じ JAN を2つの端末から
--   同時に入れても、作品・版・購入予定が2組できないよう、JAN ごとのロックで1つずつ動かす。
-- delete_wishlist_item：版を消すときに作品の ID を取り直し、最初に読んだ作品と違えば（間に版が
--   別の作品へ移っていれば）、その作品もロックしてから空かを確かめる。

-- 購入予定に入れ、{"work_id","edition_id","item_id","already"} を返す。
-- p_edition_id があれば、その版を入れる（作品・版の引数は使わない）。その版がすでに購入予定にあれば
-- 新しい行を作らず、今の行を already = true で返す。
-- なければ、同じ JAN の版がもう購入予定にあれば同じく already = true で返し、
-- それもなければ register_software と同じ決まりで版（と、p_work_id がなければ作品）を作る。
create or replace function public.add_wishlist_item(
  p_work_id uuid,
  p_title text,
  p_edition_id uuid,
  p_platform_id uuid,
  p_edition_name text,
  p_jan text,
  p_image_key text,
  p_source text,
  p_source_ref text,
  p_memo text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_work_id uuid := p_work_id;
  v_edition_id uuid := p_edition_id;
  v_item_id uuid;
begin
  if v_edition_id is not null then
    -- 版をロックしてから確かめる。同じ版を同時に入れても行は1つになる
    select work_id into v_work_id from public.editions where id = v_edition_id for update;
    if not found then
      raise exception 'edition not found' using errcode = 'P0002';
    end if;
    select id into v_item_id from public.wishlist_items where edition_id = v_edition_id
      order by created_at limit 1;
    if v_item_id is not null then
      return jsonb_build_object('work_id', v_work_id, 'edition_id', v_edition_id,
        'item_id', v_item_id, 'already', true);
    end if;
  else
    if p_jan is not null then
      -- 同じ JAN を同時に入れる処理を1つずつにする（ロックはトランザクションの終わりまで持つ）。
      -- 先の処理が終わってから次の select が動くので、先に入れた購入予定が見える
      perform pg_advisory_xact_lock(
        hashtext('add_wishlist_item'), hashtext((select auth.uid())::text || ':' || p_jan));
      -- 同じ JAN の版がもう購入予定にあれば、新しい版を作らず今の行を返す。
      -- 入れようとしたメモは使わない（今のメモを残す。画面で知らせる）
      select i.id, e.id, e.work_id into v_item_id, v_edition_id, v_work_id
        from public.wishlist_items i join public.editions e on e.id = i.edition_id
        where e.jan = p_jan
        order by i.created_at limit 1;
      if v_item_id is not null then
        return jsonb_build_object('work_id', v_work_id, 'edition_id', v_edition_id,
          'item_id', v_item_id, 'already', true);
      end if;
      v_work_id := p_work_id;
    end if;

    if v_work_id is null then
      insert into public.works (title, cover_image_key)
        values (p_title, p_image_key)
        returning id into v_work_id;
    elsif p_image_key is not null then
      update public.works set cover_image_key = p_image_key
        where id = v_work_id and cover_image_key is null;
    end if;

    insert into public.editions (work_id, platform_id, edition_name, jan, image_key, source, source_ref)
      values (v_work_id, p_platform_id, p_edition_name, p_jan, p_image_key, p_source, p_source_ref)
      returning id into v_edition_id;
  end if;

  insert into public.wishlist_items (edition_id, memo)
    values (v_edition_id, coalesce(p_memo, ''))
    returning id into v_item_id;

  return jsonb_build_object('work_id', v_work_id, 'edition_id', v_edition_id,
    'item_id', v_item_id, 'already', false);
end
$$;

-- 購入予定から外す。消した中で一番大きいものを返す：'item'、'edition'、'work'
-- 版に1本もなく、ほかの購入予定もなければ版を消し、作品に版がなくなれば作品も消す（delete_copy と同じ考え方）。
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
