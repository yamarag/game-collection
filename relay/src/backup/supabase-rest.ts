import { primaryKeyOf, type Row, type TableName } from "./tables";

// Supabase の REST（PostgREST）から、秘密キーで表の全行を読む。Workers 専用の API は使わない
export async function fetchAllRows(
  table: TableName,
  opts: { supabaseUrl: string; secretKey: string; fetch: typeof fetch; pageSize?: number },
): Promise<Row[]> {
  const pageSize = opts.pageSize ?? 1000;
  const params = new URLSearchParams({ select: "*", order: primaryKeyOf(table) });
  const url = `${opts.supabaseUrl.replace(/\/+$/, "")}/rest/v1/${table}?${params}`;
  const rows: Row[] = [];
  // サーバー側の上限（max_rows）で頼んだ件数より短く返ることがあるので、空のページまで続ける。
  // 範囲の外を頼むと PostgREST は 200 で空の配列を返す
  for (let from = 0; ; ) {
    const res = await opts.fetch(url, {
      headers: {
        apikey: opts.secretKey,
        range: `${from}-${from + pageSize - 1}`,
        accept: "application/json",
      },
    });
    if (res.status !== 200 && res.status !== 206) {
      await res.body?.cancel();
      throw new Error(`${table} を読めませんでした（${res.status}）`);
    }
    const page = (await res.json()) as Row[];
    if (page.length === 0) return rows;
    rows.push(...page);
    from += page.length;
  }
}
