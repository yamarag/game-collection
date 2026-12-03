// 本物のキーで取得元を確かめる（手動。CI では動かさない）。
// 使い方（relay/ で）：bun run check:sources -- --jan <JAN> | --title <タイトル>
// relay/.dev.vars の取得元のキーを読む。キーや URL は出力しない。
import type { SourceId } from "../src/api-types";
import { lookup } from "../src/sources/lookup";
import { normalizeJan, normalizeTitleQuery } from "../src/sources/normalize";
import { createIgdbSource } from "../src/sources/igdb";
import { createRakutenSource } from "../src/sources/rakuten";
import { createYahooSource } from "../src/sources/yahoo";
import type { LookupQuery } from "../src/sources/types";

declare const process: { exitCode?: number };
declare const Bun: {
  argv: string[];
  file(path: string): { exists(): Promise<boolean>; text(): Promise<string> };
};

function parseDevVars(text: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) vars[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
  }
  return vars;
}

// IGDB のトークンの保存先（メモリだけ）
function memoryBucket(): R2Bucket {
  const store = new Map<string, string>();
  return {
    async get(key: string) {
      const v = store.get(key);
      return v === undefined ? null : { json: async () => JSON.parse(v), text: async () => v };
    },
    async put(key: string, value: string) {
      store.set(key, value);
      return null;
    },
  } as unknown as R2Bucket;
}

function parseQuery(argv: string[]): LookupQuery {
  const jan = argv.indexOf("--jan");
  const title = argv.indexOf("--title");
  if (jan >= 0) {
    const value = normalizeJan(argv[jan + 1] ?? "");
    if (value) return { kind: "jan", jan: value };
  } else if (title >= 0) {
    const value = normalizeTitleQuery(argv[title + 1] ?? "");
    if (value) return { kind: "title", title: value };
  }
  throw new Error("使い方: bun run check:sources -- --jan <JAN> | --title <タイトル>");
}

async function main(): Promise<void> {
  const query = parseQuery(Bun.argv.slice(2));
  const file = Bun.file(new URL("../.dev.vars", import.meta.url).pathname);
  if (!(await file.exists()))
    throw new Error(
      "relay/.dev.vars がありません（.dev.vars.example をコピーして値を入れてください）",
    );
  const env = parseDevVars(await file.text());
  const adapters = [
    createRakutenSource({
      applicationId: env.RAKUTEN_APPLICATION_ID || undefined,
      accessKey: env.RAKUTEN_ACCESS_KEY || undefined,
      referer: env.RAKUTEN_REFERER || undefined,
    }),
    createYahooSource({ clientId: env.YAHOO_CLIENT_ID || undefined }),
    createIgdbSource({
      clientId: env.IGDB_CLIENT_ID || undefined,
      clientSecret: env.IGDB_CLIENT_SECRET || undefined,
    }),
  ];
  const order: SourceId[] = ["rakuten", "yahoo", "igdb"];
  const result = await lookup(query, {
    adapters,
    order,
    all: true,
    ctx: {
      fetch: (input, init) => fetch(input, init),
      data: memoryBucket(),
      now: () => new Date(),
    },
  });
  for (const attempt of result.attempts) {
    const found = result.candidates.filter((c) => c.source === attempt.source);
    console.log(`${attempt.source}: ${attempt.status}（候補 ${found.length} 件）`);
    const first = found[0];
    if (first) {
      console.log(`  タイトル: ${first.title}`);
      console.log(`  元の商品名: ${first.rawTitle}`);
      console.log(
        `  機種: ${first.platformName ?? "（推測できず）"} / 元の表記: ${first.rawPlatform ?? "なし"}`,
      );
      console.log(`  JAN: ${first.jan ?? "なし"}`);
      console.log(`  画像: ${first.imageUrl ?? "なし"}`);
    }
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
