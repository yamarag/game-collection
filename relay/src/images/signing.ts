import type { ImageVariant } from "./store";

const encoder = new TextEncoder();

function hmacKey(key: string, usages: Array<"sign" | "verify">): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    usages,
  );
}

/** 署名用の鍵を読み込む。1回の依頼で何百もの URL に署名するとき、鍵の読み込みを1回で済ませる */
export function importSigningKey(key: string): Promise<CryptoKey> {
  return hmacKey(key, ["sign"]);
}

function message(
  ownerId: string,
  imageKey: string,
  variant: ImageVariant,
  exp: number,
): Uint8Array {
  return encoder.encode(`${ownerId}/${imageKey}/${variant}/${exp}`);
}

function toBase64Url(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** 期限：次の正時に1時間を足した UNIX 秒（1〜2時間。同じ1時間の中では同じ URL になる） */
export function signatureExpiry(now: Date): number {
  const hour = 3600;
  const seconds = Math.floor(now.getTime() / 1000);
  return (Math.floor(seconds / hour) + 2) * hour;
}

export async function signImageUrl(opts: {
  baseUrl: string;
  ownerId: string;
  imageKey: string;
  variant: ImageVariant;
  exp: number;
  key: string | CryptoKey;
}): Promise<string> {
  const sig = await crypto.subtle.sign(
    "HMAC",
    typeof opts.key === "string" ? await importSigningKey(opts.key) : opts.key,
    message(opts.ownerId, opts.imageKey, opts.variant, opts.exp),
  );
  const url = new URL(`/images/${opts.ownerId}/${opts.imageKey}/${opts.variant}`, opts.baseUrl);
  url.searchParams.set("exp", String(opts.exp));
  url.searchParams.set("sig", toBase64Url(sig));
  return url.toString();
}

export async function verifyImageSignature(opts: {
  ownerId: string;
  imageKey: string;
  variant: ImageVariant;
  exp: number;
  sig: string;
  key: string;
  now: Date;
}): Promise<boolean> {
  if (!Number.isSafeInteger(opts.exp) || opts.exp * 1000 <= opts.now.getTime()) return false;
  const sig = fromBase64Url(opts.sig);
  if (!sig) return false;
  return crypto.subtle.verify(
    "HMAC",
    await hmacKey(opts.key, ["verify"]),
    sig,
    message(opts.ownerId, opts.imageKey, opts.variant, opts.exp),
  );
}
