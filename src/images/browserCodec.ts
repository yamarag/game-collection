import type { DecodedImage, ImageCodec } from "./resize";

type Bitmap = DecodedImage & { bitmap: ImageBitmap };

// ブラウザの createImageBitmap と canvas で縮小する。jsdom では動かないので、実機のブラウザで確かめる
export const browserCodec: ImageCodec = {
  async decode(source) {
    // iPhone の写真の向き（EXIF）を直して読む
    const bitmap = await createImageBitmap(source, { imageOrientation: "from-image" });
    return { width: bitmap.width, height: bitmap.height, bitmap, close: () => bitmap.close() };
  },
  async encode(image, { width, height }, quality) {
    const { bitmap } = image as Bitmap;
    if (typeof OffscreenCanvas !== "undefined") {
      const canvas = new OffscreenCanvas(width, height);
      draw(canvas.getContext("2d"), bitmap, width, height);
      return canvas.convertToBlob({ type: "image/jpeg", quality });
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext("2d"), bitmap, width, height);
    return new Promise((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("画像を書き出せませんでした"))),
        "image/jpeg",
        quality,
      ),
    );
  },
};

function draw(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null,
  bitmap: ImageBitmap,
  width: number,
  height: number,
) {
  if (!ctx) throw new Error("画像を書き出せませんでした");
  // JPEG は透過を持てないので、透過の部分は白にする
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
}
