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
  for (let from = 0; ; from += pageSize) {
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
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}
