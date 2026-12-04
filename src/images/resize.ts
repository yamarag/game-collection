// 画像を端末側で縮小する。中継役（Workers の無料プラン）では縮小できないため（P3 の計画で確定）

export interface DecodedImage {
  width: number;
  height: number;
  close(): void;
}

export interface ImageCodec {
  decode(source: Blob): Promise<DecodedImage>;
  encode(
    image: DecodedImage,
    size: { width: number; height: number },
    quality: number,
  ): Promise<Blob>;
}

const QUALITIES = [0.82, 0.72, 0.62, 0.52, 0.42];

// 元画像：長辺1280px・200KB前後（状態の写真の決まり）。上限は中継役の POST /images と同じ
const ORIGINAL = { maxSide: 1280, targetBytes: 204_800, maxBytes: 2_097_152 };
// 一覧用の小さい画像：長辺400px
const THUMB = { maxSide: 400, targetBytes: 40_960, maxBytes: 262_144 };

/** 長辺を maxSide 以下に縮める（拡大はしない） */
export function fitWithin(
  width: number,
  height: number,
  maxSide: number,
): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** 画質を下げながら、targetBytes 以下になった最初のものを返す */
export async function encodeUnderTarget(
  encode: (quality: number) => Promise<Blob>,
  targetBytes: number,
  maxBytes: number,
): Promise<Blob> {
  let smallest: Blob | null = null;
  for (const quality of QUALITIES) {
    const blob = await encode(quality);
    if (blob.size <= targetBytes) return blob;
    if (!smallest || blob.size < smallest.size) smallest = blob;
  }
  if (!smallest || smallest.size > maxBytes) {
    throw new Error("画像を十分に小さくできませんでした");
  }
  return smallest;
}

export async function prepareImage(
  source: Blob,
  codec?: ImageCodec,
): Promise<{ original: Blob; thumb: Blob }> {
  const c = codec ?? (await import("./browserCodec")).browserCodec;
  let image: DecodedImage;
  try {
    image = await c.decode(source);
  } catch {
    throw new Error("画像を読み込めませんでした");
  }
  try {
    const make = (spec: typeof ORIGINAL) => {
      const size = fitWithin(image.width, image.height, spec.maxSide);
      return encodeUnderTarget((q) => c.encode(image, size, q), spec.targetBytes, spec.maxBytes);
    };
    const original = await make(ORIGINAL);
    const thumb = await make(THUMB);
    return { original, thumb };
  } finally {
    image.close();
  }
}
