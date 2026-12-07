-- 購入予定をまとめて変えるデータベースの関数：追加する、外す、「買った」で登録して外す
-- どれも security invoker：行レベルセキュリティの中で動き、他人の行は見えない。
-- どこかで失敗すれば、関数は1つのトランザクションなので何も残らない。

-- 購入予定に入れ、{"work_id","edition_id","item_id","already"} を返す。
-- p_edition_id があれば、その版を入れる（作品・版の引数は使わない）。その版がすでに購入予定にあれば
-- 新しい行を作らず、今の行を already = true で返す。
-- なければ register_software と同じ決まりで版（と、p_work_id がなければ作品）を作る。
create function public.add_wishlist_item(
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
create function public.delete_wishlist_item(p_item_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_edition_id uuid;
  v_work_id uuid;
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

  delete from public.editions where id = v_edition_id;

  if exists (select 1 from public.editions where work_id = v_work_id) then
    return 'edition';
  end if;

  delete from public.works where id = v_work_id;
  return 'work';
end
$$;

-- 「買った」：購入予定を確かめてから register_software で1本を登録し、購入予定から外す。
-- 引数は p_wishlist_item_id の後に register_software と同じもの。戻り値も register_software と同じ。
-- 別の版として登録したときは、購入予定の版は1本もなければ消える（作品は新しい版があるので残る）。
-- 1本を足す前に、delete_wishlist_item と同じ作品→版の順でロックする。先に1本を足すと、外部キーの
-- 確認で版にロックを取った後で作品のロックを待つことになり、同じ版を外す処理と重なるとデッドロックになる。
create function public.register_purchase(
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
begin
  select i.edition_id, e.work_id into v_edition_id, v_work_id
    from public.wishlist_items i join public.editions e on e.id = i.edition_id
    where i.id = p_wishlist_item_id;
  if not found then
    raise exception 'wishlist item not found' using errcode = 'P0002';
  end if;

  perform 1 from public.works where id = v_work_id for update;
  perform 1 from public.editions where id = v_edition_id for update;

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

revoke execute on function public.add_wishlist_item(uuid, text, uuid, uuid, text, text, text, text, text, text) from public, anon;
revoke execute on function public.delete_wishlist_item(uuid) from public, anon;
revoke execute on function public.register_purchase(uuid, uuid, text, uuid, uuid, text, text, text, text, text, text, smallint, boolean, boolean, text, text[]) from public, anon;
grant execute on function public.add_wishlist_item(uuid, text, uuid, uuid, text, text, text, text, text, text) to authenticated;
grant execute on function public.delete_wishlist_item(uuid) to authenticated;
grant execute on function public.register_purchase(uuid, uuid, text, uuid, uuid, text, text, text, text, text, text, smallint, boolean, boolean, text, text[]) to authenticated;
