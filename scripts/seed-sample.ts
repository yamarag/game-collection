import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { parseEmailArg, readEnvConfig } from "./lib/prompt";

export type SeedOptions = { url: string; secretKey: string; email: string };

export function assertLocalSupabase(url: string): void {
  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    hostname = "";
  }
  if (!["localhost", "127.0.0.1", "[::1]"].includes(hostname)) {
    throw new Error("見本データは手元の Supabase にだけ入れられます");
  }
}

type CopySeed =
  | { format: "download"; memo?: string }
  | {
      format: "package";
      condition: number;
      hasBox: boolean;
      hasManual: boolean;
      memo?: string;
    };
type EditionSeed = {
  platform: string;
  name?: string;
  jan?: string;
  copies: CopySeed[];
  wishlistMemo?: string;
};
type WorkSeed = { title: string; editions: EditionSeed[] };

const P = (condition: number, hasBox: boolean, hasManual: boolean, memo = ""): CopySeed => ({
  format: "package",
  condition,
  hasBox,
  hasManual,
  memo,
});
const D = (memo = ""): CopySeed => ({ format: "download", memo });

// 題名はすべて架空。画面の見本（P2 のモックアップ）に合わせている。
const WORKS: WorkSeed[] = [
  {
    title: "星降る丘のレーサー",
    editions: [
      {
        platform: "Nintendo Switch",
        name: "通常版",
        jan: "4902370551234",
        copies: [P(4, true, true)],
      },
      { platform: "Steam（PC）", copies: [D("セールで購入")] },
    ],
  },
  {
    title: "ぷちぷちパズル王国",
    editions: [
      {
        platform: "ニンテンドー3DS",
        jan: "4902370519876",
        copies: [P(3, true, false, "説明書なし"), P(5, true, true, "未開封")],
      },
    ],
  },
  {
    // 題名の ﾄﾞﾗｺﾞﾝ は半角カナ。検索の確認用
    title: "ﾄﾞﾗｺﾞﾝ・クエスト外伝 風の章",
    editions: [
      { platform: "スーパーファミコン", copies: [P(2, false, false, "端子に汚れ")] },
      {
        platform: "PlayStation 4",
        name: "リマスター版",
        jan: "4988601012345",
        copies: [P(4, true, true)],
      },
    ],
  },
  {
    title: "海底都市アトラ",
    editions: [
      {
        platform: "PlayStation 5",
        name: "限定版",
        jan: "4948872012345",
        copies: [P(5, true, true, "特典つき")],
      },
    ],
  },
  {
    title: "ネオンシティ・ランナーズ",
    editions: [
      { platform: "Xbox Series X|S", copies: [D()] },
      { platform: "Steam（PC）", copies: [D()] },
    ],
  },
  {
    title: "森のくまさん牧場物語",
    editions: [{ platform: "Nintendo Switch 2", jan: "4902370560011", copies: [P(5, true, true)] }],
  },
  {
    title: "ギャラクシー・ストライカーズ",
    editions: [{ platform: "メガドライブ", copies: [P(3, true, true, "箱に日焼け")] }],
  },
  {
    title: "迷宮のアルケミスト",
    editions: [
      { platform: "ゲームボーイアドバンス", copies: [P(1, false, false, "セーブが消える")] },
    ],
  },
  {
    title: "カートでGO! ワールドツアー",
    editions: [
      { platform: "Wii U", jan: "4902370522221", copies: [P(4, true, true)] },
      {
        platform: "Nintendo Switch",
        name: "デラックス",
        jan: "4902370533332",
        copies: [P(5, true, true), P(4, true, false, "貸し出し用")],
      },
    ],
  },
  { title: "夜明けの剣士", editions: [{ platform: "PlayStation 2", copies: [P(3, true, true)] }] },
  {
    // 持っていない版を購入予定に入れた作品（所持品の一覧には出ない）
    title: "ドットの冒険 64",
    editions: [{ platform: "NINTENDO64", copies: [], wishlistMemo: "状態のよいものを探す" }],
  },
  { title: "しずかな灯台", editions: [{ platform: "Steam（PC）", copies: [D()] }] },
];

type ConsoleSeed = {
  platform: string;
  modelNumber: string;
  colorEdition?: string;
  jan?: string;
  condition: number;
  hasBox: boolean;
  hasManual: boolean;
  hasAccessories: boolean;
  memo: string;
};

const CONSOLES: ConsoleSeed[] = [
  {
    platform: "Nintendo Switch",
    modelNumber: "HEG-001",
    colorEdition: "ホワイト",
    jan: "4902370548495",
    condition: 4,
    hasBox: true,
    hasManual: true,
    hasAccessories: true,
    memo: "付属品はすべてあり",
  },
  {
    platform: "スーパーファミコン",
    modelNumber: "SHVC-001",
    condition: 2,
    hasBox: false,
    hasManual: false,
    hasAccessories: false,
    memo: "黄ばみあり",
  },
  {
    platform: "PlayStation 5",
    modelNumber: "CFI-2000 B01",
    colorEdition: "デジタル・エディション",
    condition: 5,
    hasBox: true,
    hasManual: true,
    hasAccessories: true,
    memo: "",
  },
];

async function findUserId(supabase: SupabaseClient, email: string): Promise<string> {
  const wanted = email.trim().toLowerCase();
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`利用者を調べられませんでした: ${error.message}`);
    const found = data.users.find((u) => u.email?.toLowerCase() === wanted);
    if (found) return found.id;
    if (data.users.length < 200) throw new Error("そのメールアドレスの利用者がいません");
  }
}

function check<T>(
  label: string,
  res: { data: T; error: { message: string } | null },
): NonNullable<T> {
  if (res.error || !res.data) {
    throw new Error(`${label}の登録に失敗しました: ${res.error?.message ?? "不明なエラー"}`);
  }
  return res.data;
}

export async function seedSample(
  opts: SeedOptions,
): Promise<{ works: number; consoleModels: number }> {
  assertLocalSupabase(opts.url);
  const supabase = createClient(opts.url, opts.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const ownerId = await findUserId(supabase, opts.email);

  const existing = await supabase
    .from("works")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ownerId);
  if (existing.error) throw new Error(`作品を調べられませんでした: ${existing.error.message}`);
  if ((existing.count ?? 0) > 0) throw new Error("すでにデータがあるので入れません");

  // 機種の一覧（platforms）はアカウントごとの初期の行で、利用者が入れたデータではないので数えない。ゲーム機の情報だけがあるアカウントにも入れない
  const existingModels = await supabase
    .from("console_models")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ownerId);
  if (existingModels.error) {
    throw new Error(`ゲーム機を調べられませんでした: ${existingModels.error.message}`);
  }
  if ((existingModels.count ?? 0) > 0) {
    throw new Error("すでにゲーム機のデータがあるので入れません");
  }

  const platformRows = check(
    "機種の取得",
    await supabase.from("platforms").select("id, name").eq("owner_id", ownerId),
  );
  const platformId = (name: string): string => {
    const row = platformRows.find((p) => p.name === name);
    if (!row) throw new Error(`機種「${name}」がありません`);
    return row.id;
  };

  const workIds: string[] = [];
  const modelIds: string[] = [];
  try {
    for (const work of WORKS) {
      const w = check(
        "作品",
        await supabase
          .from("works")
          .insert({ owner_id: ownerId, title: work.title })
          .select("id")
          .single(),
      );
      workIds.push(w.id);
      for (const edition of work.editions) {
        const e = check(
          "版",
          await supabase
            .from("editions")
            .insert({
              owner_id: ownerId,
              work_id: w.id,
              platform_id: platformId(edition.platform),
              edition_name: edition.name ?? null,
              jan: edition.jan ?? null,
              source: "manual",
            })
            .select("id")
            .single(),
        );
        if (edition.copies.length > 0) {
          const copies = await supabase.from("copies").insert(
            edition.copies.map((c) => ({
              owner_id: ownerId,
              edition_id: e.id,
              format: c.format,
              condition: c.format === "package" ? c.condition : null,
              has_box: c.format === "package" ? c.hasBox : null,
              has_manual: c.format === "package" ? c.hasManual : null,
              memo: c.memo ?? "",
            })),
          );
          if (copies.error) throw new Error(`本の登録に失敗しました: ${copies.error.message}`);
        }
        if (edition.wishlistMemo !== undefined) {
          const wish = await supabase
            .from("wishlist_items")
            .insert({ owner_id: ownerId, edition_id: e.id, memo: edition.wishlistMemo });
          if (wish.error) throw new Error(`購入予定の登録に失敗しました: ${wish.error.message}`);
        }
      }
    }
    for (const c of CONSOLES) {
      const m = check(
        "ゲーム機",
        await supabase
          .from("console_models")
          .insert({
            owner_id: ownerId,
            platform_id: platformId(c.platform),
            model_number: c.modelNumber,
            color_edition: c.colorEdition ?? null,
            jan: c.jan ?? null,
            source: "manual",
          })
          .select("id")
          .single(),
      );
      modelIds.push(m.id);
      const unit = await supabase.from("console_units").insert({
        owner_id: ownerId,
        console_model_id: m.id,
        condition: c.condition,
        has_box: c.hasBox,
        has_manual: c.hasManual,
        has_accessories: c.hasAccessories,
        memo: c.memo,
      });
      if (unit.error) throw new Error(`ゲーム機の個体の登録に失敗しました: ${unit.error.message}`);
    }
  } catch (e) {
    // 再実行できるよう、この実行で入れたものを消す（版・本・購入予定・個体は連鎖して消える）
    if (workIds.length > 0) await supabase.from("works").delete().in("id", workIds);
    if (modelIds.length > 0) await supabase.from("console_models").delete().in("id", modelIds);
    throw e;
  }
  return { works: workIds.length, consoleModels: modelIds.length };
}

async function main(): Promise<void> {
  const email = parseEmailArg(process.argv.slice(2), "bun run seed:sample <email>");
  const { url, secretKey } = readEnvConfig();
  assertLocalSupabase(url);
  const result = await seedSample({ url, secretKey, email });
  // メールアドレスや利用者IDは出さない
  console.log(`見本データを入れました（作品${result.works}、ゲーム機${result.consoleModels}）。`);
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
