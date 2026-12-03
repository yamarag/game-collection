const DOH = "https://cloudflare-dns.com/dns-query";

/** DNS over HTTPS で A と AAAA を引く。失敗は例外 */
export async function resolveHost(host: string, fetch: typeof globalThis.fetch): Promise<string[]> {
  const lookup = async (type: "A" | "AAAA", code: number): Promise<string[]> => {
    const params = new URLSearchParams({ name: host, type });
    const res = await fetch(`${DOH}?${params}`, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`DNS の問い合わせに失敗しました（${res.status}）`);
    const body = (await res.json()) as { Answer?: { type: number; data: string }[] };
    return (body.Answer ?? []).filter((a) => a.type === code).map((a) => a.data);
  };
  const [a, aaaa] = await Promise.all([lookup("A", 1), lookup("AAAA", 28)]);
  return [...a, ...aaaa];
}
