-- 機種の並び順を、渡した ID の並びのとおりに 1, 2, 3… と振り直す（設定画面の並べ替え）。
-- security invoker：行レベルセキュリティの中で動き、他人の機種は見えない。
-- 渡した ID が自分の機種の全部とちょうど一致しないとき（足りない・余分・重複・null・他人の ID）は、
-- 何も変えずに P0002 で失敗する。ほかの画面で機種を追加した直後の古い並びで上書きしないため。
create function public.reorder_platforms(p_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_owned int;
  v_matched int;
begin
  -- 並べ替えの途中でほかの接続が機種を変えないよう、自分の機種をロックしてから数える
  perform 1 from public.platforms for update;
  select count(*) into v_owned from public.platforms;
  select count(distinct p.id) into v_matched
    from public.platforms p
    where p.id = any(p_ids);

  if p_ids is null
     or array_position(p_ids, null) is not null
     or coalesce(array_length(p_ids, 1), 0) <> v_owned
     or v_matched <> v_owned then
    raise exception 'platform ids do not match' using errcode = 'P0002';
  end if;

  update public.platforms p
    set sort_order = o.ord
    from unnest(p_ids) with ordinality as o(id, ord)
    where p.id = o.id;
end;
$$;

-- Postgres は新しい関数の実行権を public に付けるので、明示的に外す
revoke execute on function public.reorder_platforms(uuid[]) from public, anon;
grant execute on function public.reorder_platforms(uuid[]) to authenticated;
