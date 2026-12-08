-- 詳細画面から、1本・1台・版を写真や画像と一緒に書き換える関数：update_copy / update_console_unit / update_edition
-- どれも security invoker：行レベルセキュリティの中で動き、他人の行は見えない。
-- 対象の行がなければ P0002 を投げる（画面は NotFoundError として扱う）。
-- 写真の上限（5枚）とダウンロード版に写真を付けない決まりは、既存のトリガーが確かめる。
-- どこかで失敗すれば、関数は1つのトランザクションなので何も残らない。

-- 1本の項目を書き換え、p_remove_photo_ids の写真を消し、p_add_photo_keys を写真として足す。
-- p_format が download なら、その1本の写真をすべて消してから書き換える（トリガーに当たらないよう、先に消す）。
-- 足す写真の created_at は、register_software と同じく渡した順に1マイクロ秒ずつずらす。
create function public.update_copy(
  p_copy_id uuid,
  p_format text,
  p_condition smallint,
  p_has_box boolean,
  p_has_manual boolean,
  p_memo text,
  p_remove_photo_ids uuid[],
  p_add_photo_keys text[]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from public.copies where id = p_copy_id for update;
  if not found then
    raise exception 'copy not found' using errcode = 'P0002';
  end if;

  if p_format = 'download' then
    delete from public.photos where copy_id = p_copy_id;
  else
    delete from public.photos
      where copy_id = p_copy_id and id = any (coalesce(p_remove_photo_ids, '{}'));
  end if;

  update public.copies
    set format = p_format,
        condition = p_condition,
        has_box = p_has_box,
        has_manual = p_has_manual,
        memo = coalesce(p_memo, '')
    where id = p_copy_id;

  insert into public.photos (copy_id, image_key, created_at)
    select p_copy_id, k.key, now() + (k.ord * interval '1 microsecond')
      from unnest(coalesce(p_add_photo_keys, '{}')) with ordinality as k(key, ord);
end
$$;

-- 1台の項目を書き換え、写真を消して足す。update_copy と同じ流れ（形態はないので、写真をすべて消す手順はない）。
create function public.update_console_unit(
  p_unit_id uuid,
  p_condition smallint,
  p_has_box boolean,
  p_has_manual boolean,
  p_has_accessories boolean,
  p_memo text,
  p_remove_photo_ids uuid[],
  p_add_photo_keys text[]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from public.console_units where id = p_unit_id for update;
  if not found then
    raise exception 'console unit not found' using errcode = 'P0002';
  end if;

  delete from public.photos
    where console_unit_id = p_unit_id and id = any (coalesce(p_remove_photo_ids, '{}'));

  update public.console_units
    set condition = p_condition,
        has_box = p_has_box,
        has_manual = p_has_manual,
        has_accessories = p_has_accessories,
        memo = coalesce(p_memo, '')
    where id = p_unit_id;

  insert into public.photos (console_unit_id, image_key, created_at)
    select p_unit_id, k.key, now() + (k.ord * interval '1 microsecond')
      from unnest(coalesce(p_add_photo_keys, '{}')) with ordinality as k(key, ord);
end
$$;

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
create function public.update_edition(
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
  select work_id into v_work_id from public.editions where id = p_edition_id;
  if not found then
    raise exception 'edition not found' using errcode = 'P0002';
  end if;

  -- 作品→版の順にロックし、ロックしてから版を読み直す（delete_copy の #48 の直しと同じ形）。
  -- ロックの前に読んだ作品から、間に版が別の作品へ移っていれば、移った先の作品をロックし直して読み直す。
  -- 古い画像（v_old）は、ロックした後の版から読む。
  loop
    select cover_image_key into v_cover
      from public.works where id = v_work_id for update;
    select work_id, image_key into v_locked_work_id, v_old
      from public.editions where id = p_edition_id for update;
    if not found then
      raise exception 'edition not found' using errcode = 'P0002';
    end if;
    exit when v_locked_work_id = v_work_id;
    v_work_id := v_locked_work_id;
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

revoke execute on function public.update_copy(uuid, text, smallint, boolean, boolean, text, uuid[], text[]) from public, anon;
revoke execute on function public.update_console_unit(uuid, smallint, boolean, boolean, boolean, text, uuid[], text[]) from public, anon;
revoke execute on function public.update_edition(uuid, uuid, text, text, boolean, text, boolean) from public, anon;
grant execute on function public.update_copy(uuid, text, smallint, boolean, boolean, text, uuid[], text[]) to authenticated;
grant execute on function public.update_console_unit(uuid, smallint, boolean, boolean, boolean, text, uuid[], text[]) to authenticated;
grant execute on function public.update_edition(uuid, uuid, text, text, boolean, text, boolean) to authenticated;
