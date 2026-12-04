import type { RelayApi } from "@/relay/client";
import { prepareImage, type ImageCodec } from "./resize";

export type ImageSource = { kind: "url"; url: string } | { kind: "file"; file: Blob };

/** URL（中継役が安全確認して取り込む）かファイルの画像を、端末で縮小して保存し、imageKey を返す */
export async function uploadImageSource(
  relay: RelayApi,
  source: ImageSource,
  codec?: ImageCodec,
): Promise<string> {
  const blob = source.kind === "url" ? await relay.fetchImage(source.url) : source.file;
  const files = await prepareImage(blob, codec);
  return relay.uploadImage(files);
}
