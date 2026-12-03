// 画像の保存量（バイト）を DATA の state/usage.json に持つ。アップロードで足し、毎日数え直す
const USAGE_KEY = "state/usage.json";
const MAX_ATTEMPTS = 20;

function parseBytes(text: string): number {
  try {
    const { bytes } = JSON.parse(text) as { bytes?: unknown };
    return typeof bytes === "number" && bytes >= 0 ? bytes : 0;
  } catch {
    return 0;
  }
}

export async function readUsage(data: R2Bucket): Promise<number> {
  const obj = await data.get(USAGE_KEY);
  return obj ? parseBytes(await obj.text()) : 0;
}

/**
 * 保存量に delta を足す。足した後が limit を超えるなら足さずに false。
 * 同時のアップロードで確認と加算が抜けないよう、読んだときの etag と変わっていないときだけ書く（変わっていたら読み直す）
 */
export async function tryAddUsage(
  data: R2Bucket,
  delta: number,
  limit: number,
  now: Date,
): Promise<boolean> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const obj = await data.get(USAGE_KEY);
    const current = obj ? parseBytes(await obj.text()) : 0;
    const next = Math.max(0, current + delta);
    if (delta > 0 && next > limit) return false;
    const written = await data.put(
      USAGE_KEY,
      JSON.stringify({ bytes: next, countedAt: now.toISOString() }),
      // まだないときは、ないときだけ作る（If-None-Match: *）
      { onlyIf: obj ? { etagMatches: obj.etag } : new Headers({ "if-none-match": "*" }) },
    );
    if (written) return true;
  }
  throw new Error("保存量を更新できませんでした（同時の更新が続いています）");
}

/**
 * 毎日の数え直し。count() で数えた合計を書くが、数えているあいだにアップロードや戻しで増減した分は足して残す
 * （数える前に読んだ値との差）。数え終わった画像の分が重なって多めになることはあるが、次の数え直しで正しくなる
 */
export async function recountUsage(
  data: R2Bucket,
  count: () => Promise<number>,
  now: Date,
): Promise<void> {
  const before = await readUsage(data);
  const total = await count();
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const obj = await data.get(USAGE_KEY);
    const current = obj ? parseBytes(await obj.text()) : 0;
    const next = Math.max(0, total + (current - before));
    const written = await data.put(
      USAGE_KEY,
      JSON.stringify({ bytes: next, countedAt: now.toISOString() }),
      { onlyIf: obj ? { etagMatches: obj.etag } : new Headers({ "if-none-match": "*" }) },
    );
    if (written) return;
  }
  throw new Error("保存量を更新できませんでした（同時の更新が続いています）");
}
