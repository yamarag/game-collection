import type { ImageType } from "./sniff";

export type ImageVariant = "original" | "thumb";
export const IMAGE_VARIANTS: readonly ImageVariant[] = ["original", "thumb"];

const IMAGE_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isImageKey(value: unknown): value is string {
  return typeof value === "string" && IMAGE_KEY.test(value);
}

export function isImageVariant(value: string): value is ImageVariant {
  return (IMAGE_VARIANTS as readonly string[]).includes(value);
}

/** R2 のキー：images/<ownerId>/<imageKey>/<variant> */
export function imageObjectKey(ownerId: string, imageKey: string, variant: ImageVariant): string {
  return `images/${ownerId}/${imageKey}/${variant}`;
}

export async function putImage(
  bucket: R2Bucket,
  ownerId: string,
  files: Record<ImageVariant, { bytes: Uint8Array; contentType: ImageType }>,
): Promise<string> {
  const imageKey = crypto.randomUUID();
  for (const variant of IMAGE_VARIANTS) {
    const file = files[variant];
    await bucket.put(imageObjectKey(ownerId, imageKey, variant), file.bytes, {
      httpMetadata: { contentType: file.contentType },
    });
  }
  return imageKey;
}
