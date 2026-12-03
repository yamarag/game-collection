import type { BackupSnapshot } from "./tables";

// バックアップの形式：先頭に "GCB1"（4バイト）、IV（12バイト）、残りが AES-256-GCM の暗号文。
// 平文は JSON を gzip で縮めたもの。"GCB1" は追加認証データにも使う。
// Workers と Node/Bun の両方で動く Web 標準の API だけを使う。

const MAGIC = new TextEncoder().encode("GCB1");
const IV_BYTES = 12;

async function importKey(keyBase64: string): Promise<CryptoKey> {
  let raw: Uint8Array<ArrayBuffer>;
  try {
    raw = Uint8Array.from(atob(keyBase64), (c) => c.charCodeAt(0));
  } catch {
    throw new Error("バックアップの鍵が base64 ではありません");
  }
  if (raw.length !== 32) throw new Error("バックアップの鍵は32バイトにしてください");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function transform(
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encryptBackup(
  snapshot: BackupSnapshot,
  keyBase64: string,
): Promise<Uint8Array> {
  const key = await importKey(keyBase64);
  const plain = await transform(
    new Uint8Array(new TextEncoder().encode(JSON.stringify(snapshot))),
    new CompressionStream("gzip"),
  );
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: MAGIC }, key, plain),
  );
  const out = new Uint8Array(MAGIC.length + IV_BYTES + cipher.length);
  out.set(MAGIC, 0);
  out.set(iv, MAGIC.length);
  out.set(cipher, MAGIC.length + IV_BYTES);
  return out;
}

export async function decryptBackup(bytes: Uint8Array, keyBase64: string): Promise<BackupSnapshot> {
  const key = await importKey(keyBase64);
  if (bytes.length < MAGIC.length + IV_BYTES + 16 || !MAGIC.every((b, i) => bytes[i] === b)) {
    throw new Error("バックアップのファイルではありません");
  }
  const iv = bytes.slice(MAGIC.length, MAGIC.length + IV_BYTES);
  let plain: Uint8Array<ArrayBuffer>;
  try {
    plain = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv, additionalData: MAGIC },
        key,
        bytes.slice(MAGIC.length + IV_BYTES),
      ),
    );
  } catch {
    throw new Error("バックアップを復号できませんでした（鍵が違うか、ファイルが壊れています）");
  }
  const json = new TextDecoder().decode(await transform(plain, new DecompressionStream("gzip")));
  const snapshot = JSON.parse(json) as BackupSnapshot;
  if (snapshot.version !== 1)
    throw new Error(`知らない形式のバックアップです（version ${String(snapshot.version)}）`);
  return snapshot;
}
