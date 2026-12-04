-- 登録をまとめて行うデータベースの関数：ソフトの1本、ゲーム機の1台を、写真と一緒に1回で作る
-- どれも security invoker：行レベルセキュリティの中で動き、他人の行は見えない。
-- 子の行を足すだけなので、親の行のロックは外部キーの確認（FOR KEY SHARE）に任せる。
-- delete_copy などが親に取る FOR UPDATE とは順番に処理される。
-- 写真の上限（5枚）とダウンロード版に写真を付けない決まりは、既存のトリガーが確かめる。
-- どこかで失敗すれば、関数は1つのトランザクションなので何も残らない。

-- 1本を登録し、{"work_id","edition_id","copy_id"} を返す。
-- p_edition_id があれば、その版に1本足す（作品・版の引数は使わない）。
-- なければ新しい版を作る。p_work_id があればその作品に、なければ p_title で新しい作品を作る。
-- 作品の代表画像が空なら p_image_key を入れる。
create function public.register_software(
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
  v_work_id uuid := p_work_id;
  v_edition_id uuid := p_edition_id;
  v_copy_id uuid;
begin
  if v_edition_id is not null then
    select work_id into v_work_id from public.editions where id = v_edition_id;
    if not found then
      raise exception 'edition not found' using errcode = 'P0002';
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

  insert into public.copies (edition_id, format, condition, has_box, has_manual, memo)
    values (v_edition_id, p_format, p_condition, p_has_box, p_has_manual, coalesce(p_memo, ''))
    returning id into v_copy_id;

  insert into public.photos (copy_id, image_key, created_at)
    select v_copy_id, k.key, now() + (k.ord * interval '1 microsecond')
      from unnest(coalesce(p_photo_keys, '{}')) with ordinality as k(key, ord);

  return jsonb_build_object('work_id', v_work_id, 'edition_id', v_edition_id, 'copy_id', v_copy_id);
end
$$;

-- 1台を登録し、{"model_id","unit_id"} を返す。
-- p_model_id があれば、その機種の情報に1台足す（機種の情報の引数は使わない）。なければ機種の情報を作る。
create function public.register_console(
  p_model_id uuid,
  p_platform_id uuid,
  p_model_number text,
  p_color_edition text,
  p_jan text,
  p_image_key text,
  p_source text,
  p_source_ref text,
  p_condition smallint,
  p_has_box boolean,
  p_has_manual boolean,
  p_has_accessories boolean,
  p_memo text,
  p_photo_keys text[]
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_model_id uuid := p_model_id;
  v_unit_id uuid;
begin
  if v_model_id is not null then
    perform 1 from public.console_models where id = v_model_id;
    if not found then
      raise exception 'console model not found' using errcode = 'P0002';
    end if;
  else
    insert into public.console_models (platform_id, model_number, color_edition, jan, image_key, source, source_ref)
      values (p_platform_id, p_model_number, p_color_edition, p_jan, p_image_key, p_source, p_source_ref)
      returning id into v_model_id;
  end if;

  insert into public.console_units (console_model_id, condition, has_box, has_manual, has_accessories, memo)
    values (v_model_id, p_condition, p_has_box, p_has_manual, p_has_accessories, coalesce(p_memo, ''))
    returning id into v_unit_id;

  insert into public.photos (console_unit_id, image_key, created_at)
    select v_unit_id, k.key, now() + (k.ord * interval '1 microsecond')
      from unnest(coalesce(p_photo_keys, '{}')) with ordinality as k(key, ord);

  return jsonb_build_object('model_id', v_model_id, 'unit_id', v_unit_id);
end
$$;

revoke execute on function public.register_software(uuid, text, uuid, uuid, text, text, text, text, text, text, smallint, boolean, boolean, text, text[]) from public, anon;
revoke execute on function public.register_console(uuid, uuid, text, text, text, text, text, text, smallint, boolean, boolean, boolean, text, text[]) from public, anon;
grant execute on function public.register_software(uuid, text, uuid, uuid, text, text, text, text, text, text, smallint, boolean, boolean, text, text[]) to authenticated;
grant execute on function public.register_console(uuid, uuid, text, text, text, text, text, text, smallint, boolean, boolean, boolean, text, text[]) to authenticated;
