import { primaryKeyOf, type Row, type TableName } from "./tables";

// Supabase の REST（PostgREST）から、秘密キーで表の全行を読む。Workers 専用の API は使わない
export async function fetchAllRows(
  table: TableName,
  opts: { supabaseUrl: string; secretKey: string; fetch: typeof fetch; pageSize?: number },
): Promise<Row[]> {
  const pageSize = opts.pageSize ?? 1000;
  const key = primaryKeyOf(table);
  const base = `${opts.supabaseUrl.replace(/\/+$/, "")}/rest/v1/${table}`;
  const rows: Row[] = [];
  // ページは位置（offset）ではなく、前のページの最後の主キーの続き（key=gt.値）で読む。
  // 読んでいる間に行が足されたり消されたりしても、同じ行を2回読んだり、行を飛ばしたりしない。
  // サーバー側の上限（max_rows）で頼んだ件数より短く返ることがあるので、空のページまで続ける
  let after: unknown;
  for (;;) {
    const params = new URLSearchParams({ select: "*", order: key, limit: String(pageSize) });
    if (after !== undefined) params.set(key, `gt.${String(after)}`);
    const res = await opts.fetch(`${base}?${params}`, {
      headers: { apikey: opts.secretKey, accept: "application/json" },
    });
    if (res.status !== 200 && res.status !== 206) {
      await res.body?.cancel();
      throw new Error(`${table} を読めませんでした（${res.status}）`);
    }
    const page = (await res.json()) as Row[];
    if (page.length === 0) return rows;
    rows.push(...page);
    after = page[page.length - 1][key];
  }
}
