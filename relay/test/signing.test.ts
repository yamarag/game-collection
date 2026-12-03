import {
  importSigningKey,
  signImageUrl,
  signatureExpiry,
  verifyImageSignature,
} from "../src/images/signing";

const KEY = "test-image-signing-key";
const NOW = new Date("2026-12-03T10:15:00Z");
const EXP = Date.parse("2026-12-03T12:00:00Z") / 1000;
const IMAGE_A = "0f8fad5b-d9cb-469f-a165-70867728950e";
const IMAGE_B = "1f8fad5b-d9cb-469f-a165-70867728950e";
const base = {
  ownerId: "user-a",
  imageKey: IMAGE_A,
  variant: "thumb" as const,
};

async function signed() {
  const url = new URL(
    await signImageUrl({ baseUrl: "https://relay.test", ...base, exp: EXP, key: KEY }),
  );
  return { url, exp: Number(url.searchParams.get("exp")), sig: url.searchParams.get("sig")! };
}

test("署名した URL の形", async () => {
  const { url, exp, sig } = await signed();
  expect(url.origin + url.pathname).toBe(
    "https://relay.test/images/user-a/0f8fad5b-d9cb-469f-a165-70867728950e/thumb",
  );
  expect(exp).toBe(EXP);
  expect(sig).toMatch(/^[A-Za-z0-9_-]+$/);
});

test("署名した URL は期限内なら通る", async () => {
  const { sig } = await signed();
  expect(await verifyImageSignature({ ...base, exp: EXP, sig, key: KEY, now: NOW })).toBe(true);
});

test("所有者・画像のキー・種類・期限・鍵のどれを変えても通らない", async () => {
  const { sig } = await signed();
  const ok = { ...base, exp: EXP, sig, key: KEY, now: NOW };
  expect(await verifyImageSignature({ ...ok, ownerId: "user-b" })).toBe(false);
  expect(await verifyImageSignature({ ...ok, imageKey: IMAGE_B })).toBe(false);
  expect(await verifyImageSignature({ ...ok, variant: "original" })).toBe(false);
  expect(await verifyImageSignature({ ...ok, exp: EXP + 3600 })).toBe(false);
  expect(await verifyImageSignature({ ...ok, key: "other-key" })).toBe(false);
  expect(await verifyImageSignature({ ...ok, sig: "garbage!!" })).toBe(false);
});

test("期限ちょうど以降は通らない", async () => {
  const { sig } = await signed();
  const at = (iso: string) =>
    verifyImageSignature({ ...base, exp: EXP, sig, key: KEY, now: new Date(iso) });
  expect(await at("2026-12-03T11:59:59Z")).toBe(true);
  expect(await at("2026-12-03T12:00:00Z")).toBe(false);
});

test("signatureExpiry は次の正時＋1時間", () => {
  expect(signatureExpiry(NOW)).toBe(EXP);
  expect(signatureExpiry(new Date("2026-12-03T10:00:00Z"))).toBe(
    Date.parse("2026-12-03T12:00:00Z") / 1000,
  );
});

test("読み込んだ鍵（importSigningKey）でも同じ URL になる（1回の依頼で鍵を何度も読み込まないため）", async () => {
  const { url } = await signed();
  const key = await importSigningKey(KEY);
  expect(await signImageUrl({ baseUrl: "https://relay.test", ...base, exp: EXP, key })).toBe(
    url.toString(),
  );
});
