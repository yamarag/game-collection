// 画像の保存量（バイト）を DATA の state/usage.json に持つ。アップロードで足し、毎日数え直す
const USAGE_KEY = "state/usage.json";

export async function readUsage(data: R2Bucket): Promise<number> {
  const obj = await data.get(USAGE_KEY);
  if (!obj) return 0;
  try {
    const { bytes } = (await obj.json()) as { bytes?: unknown };
    return typeof bytes === "number" && bytes >= 0 ? bytes : 0;
  } catch {
    return 0;
  }
}

export async function writeUsage(data: R2Bucket, bytes: number, now: Date): Promise<void> {
  await data.put(USAGE_KEY, JSON.stringify({ bytes, countedAt: now.toISOString() }));
}

export async function addUsage(data: R2Bucket, bytes: number, now: Date): Promise<void> {
  await writeUsage(data, (await readUsage(data)) + bytes, now);
}
