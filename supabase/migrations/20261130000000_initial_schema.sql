-- 初期スキーマ：表、行レベルセキュリティ、整合性トリガー

-- ===== 既定の権限 =====
-- Supabase は public スキーマの将来の表・シーケンス・関数に anon と authenticated へ全権限を付ける
-- （pg_default_acl）。表を足して権限の整理を忘れると開いたままになるので、既定を外し、
-- 新しい表は必ず明示的に grant する。マイグレーションを実行する postgres が作る分が対象。
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;

-- ===== 表 =====
create table public.platforms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  short_label text not null,
  color text not null check (color in ('red','orange','yellow','green','aqua','blue','violet','magenta','gray')),
  sort_order int not null,
  created_at timestamptz not null default now(),
  unique (owner_id, name)
);

create table public.works (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (length(btrim(title)) > 0),
  cover_image_key text,
  created_at timestamptz not null default now()
);

create table public.editions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  work_id uuid not null references public.works (id) on delete cascade,
  platform_id uuid not null references public.platforms (id),
  edition_name text,
  jan text check (jan ~ '^([0-9]{8}|[0-9]{13})$'),
  image_key text,
  source text check (source in ('rakuten','yahoo','igdb','manual')),
  source_ref text,
  created_at timestamptz not null default now()
);

create table public.copies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  edition_id uuid not null references public.editions (id) on delete cascade,
  format text not null check (format in ('package','download')),
  condition smallint check (condition between 1 and 5),
  has_box boolean,
  has_manual boolean,
  memo text not null default '',
  created_at timestamptz not null default now(),
  check (
    (format = 'download' and condition is null and has_box is null and has_manual is null)
    or (format = 'package' and condition is not null and has_box is not null and has_manual is not null)
  )
);

create table public.console_models (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  platform_id uuid not null references public.platforms (id),
  model_number text,
  color_edition text,
  jan text check (jan ~ '^([0-9]{8}|[0-9]{13})$'),
  image_key text,
  source text check (source in ('rakuten','yahoo','igdb','manual')),
  source_ref text,
  created_at timestamptz not null default now()
);

create table public.console_units (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  console_model_id uuid not null references public.console_models (id) on delete cascade,
  condition smallint not null check (condition between 1 and 5),
  has_box boolean not null,
  has_manual boolean not null,
  has_accessories boolean not null,
  memo text not null default '',
  created_at timestamptz not null default now()
);

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  copy_id uuid references public.copies (id) on delete cascade,
  console_unit_id uuid references public.console_units (id) on delete cascade,
  image_key text not null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(copy_id, console_unit_id) = 1)
);

create table public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  edition_id uuid not null references public.editions (id) on delete cascade,
  memo text not null default '',
  created_at timestamptz not null default now()
);

create table public.user_settings (
  owner_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  source_priority text[] not null default '{rakuten,yahoo,igdb}'
);

-- ===== 外部キーの索引 =====
create index works_owner_id_idx on public.works (owner_id);
create index editions_owner_id_idx on public.editions (owner_id);
create index editions_work_id_idx on public.editions (work_id);
create index editions_platform_id_idx on public.editions (platform_id);
create index copies_owner_id_idx on public.copies (owner_id);
create index copies_edition_id_idx on public.copies (edition_id);
create index console_models_owner_id_idx on public.console_models (owner_id);
create index console_models_platform_id_idx on public.console_models (platform_id);
create index console_units_owner_id_idx on public.console_units (owner_id);
create index console_units_console_model_id_idx on public.console_units (console_model_id);
create index photos_owner_id_idx on public.photos (owner_id);
create index photos_copy_id_idx on public.photos (copy_id);
create index photos_console_unit_id_idx on public.photos (console_unit_id);
create index wishlist_items_owner_id_idx on public.wishlist_items (owner_id);
create index wishlist_items_edition_id_idx on public.wishlist_items (edition_id);
-- platforms は unique (owner_id, name)、user_settings は主キーが owner_id の索引を兼ねる

-- ===== 行レベルセキュリティ =====
do $rls$
declare
  t text;
begin
  foreach t in array array['platforms','works','editions','copies','console_models','console_units','photos','wishlist_items','user_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))',
      t || '_owner_all', t);
  end loop;
end
$rls$;

-- ===== 整合性トリガー =====
-- トリガーは名前順に動く。所有者の確認（_10_）を必ず先に動かし、他人の行の存在や状態を漏らさない。
-- 参照先の owner_id が自分と一致することを確かめる。引数は「列名, 参照先の表」の組の並び。
-- 行レベルセキュリティに左右されないよう security definer。参照先が見つからない場合も拒否。
create function public.enforce_same_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  i int;
  ref_id uuid;
  ref_owner uuid;
begin
  for i in 0 .. (tg_nargs / 2) - 1 loop
    ref_id := (to_jsonb(new) ->> tg_argv[i * 2])::uuid;
    if ref_id is null then
      continue;
    end if;
    execute format('select owner_id from public.%I where id = $1', tg_argv[i * 2 + 1])
      into ref_owner using ref_id;
    if ref_owner is distinct from new.owner_id then
      raise exception 'owner mismatch: %.% must reference own rows', tg_table_name, tg_argv[i * 2]
        using errcode = '23503';
    end if;
  end loop;
  return new;
end
$$;

create trigger editions_10_same_owner before insert or update on public.editions
  for each row execute function public.enforce_same_owner('work_id', 'works', 'platform_id', 'platforms');
create trigger copies_10_same_owner before insert or update on public.copies
  for each row execute function public.enforce_same_owner('edition_id', 'editions');
create trigger console_models_10_same_owner before insert or update on public.console_models
  for each row execute function public.enforce_same_owner('platform_id', 'platforms');
create trigger console_units_10_same_owner before insert or update on public.console_units
  for each row execute function public.enforce_same_owner('console_model_id', 'console_models');
create trigger photos_10_same_owner before insert or update on public.photos
  for each row execute function public.enforce_same_owner('copy_id', 'copies', 'console_unit_id', 'console_units');
create trigger wishlist_items_10_same_owner before insert or update on public.wishlist_items
  for each row execute function public.enforce_same_owner('edition_id', 'editions');

-- 写真：1本・1台あたり5枚まで、ダウンロード版には付けられない。
-- 親の行を先にロックして、同時挿入でも上限を超えないようにする。
create function public.enforce_photo_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  copy_format text;
  photo_count int;
begin
  if new.copy_id is not null then
    select format into copy_format from public.copies where id = new.copy_id for no key update;
    if copy_format = 'download' then
      raise exception 'download copies cannot have photos';
    end if;
    select count(*) into photo_count from public.photos
      where copy_id = new.copy_id and id <> new.id;
  elsif new.console_unit_id is not null then
    perform 1 from public.console_units where id = new.console_unit_id for no key update;
    select count(*) into photo_count from public.photos
      where console_unit_id = new.console_unit_id and id <> new.id;
  else
    return new;
  end if;
  if photo_count >= 5 then
    raise exception 'photo limit exceeded';
  end if;
  return new;
end
$$;

create trigger photos_20_rules before insert or update of copy_id, console_unit_id on public.photos
  for each row execute function public.enforce_photo_rules();

-- 写真つきの copy をダウンロード版に変えられない
create function public.enforce_copy_download_has_no_photos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.format = 'download' and exists (select 1 from public.photos where copy_id = new.id) then
    raise exception 'download copies cannot have photos';
  end if;
  return new;
end
$$;

create trigger copies_20_download_no_photos before update of format on public.copies
  for each row execute function public.enforce_copy_download_has_no_photos();

-- トリガー関数は RPC から呼ばれないよう実行権を外す
revoke execute on function public.enforce_same_owner() from public, anon, authenticated;
revoke execute on function public.enforce_photo_rules() from public, anon, authenticated;
revoke execute on function public.enforce_copy_download_has_no_photos() from public, anon, authenticated;
