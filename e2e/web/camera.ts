import type { Page } from "@playwright/test";

/**
 * カメラは E2E では使えないので、「読み取れた」結果を差し込む（設計書の「テスト」）。
 * getUserMedia は空の映像を返し、BarcodeDetector は毎回 jan を読めたことにする。
 * アプリは同じ値を2回続けて読めたら採用する。ページを開く前に呼ぶ
 */
export async function fakeCamera(page: Page, jan: string): Promise<void> {
  await page.addInitScript((value) => {
    // WebKit では navigator.mediaDevices そのものへの上書きが効かなかったので、プロトタイプを上書きする
    const getUserMedia = async () => new MediaStream();
    if (typeof MediaDevices !== "undefined") {
      Object.defineProperty(MediaDevices.prototype, "getUserMedia", {
        value: getUserMedia,
        configurable: true,
        writable: true,
      });
    } else {
      Object.defineProperty(navigator, "mediaDevices", {
        value: { getUserMedia },
        configurable: true,
      });
    }
    class FakeBarcodeDetector {
      static async getSupportedFormats() {
        return ["ean_13", "ean_8", "upc_a"];
      }
      async detect() {
        return [{ format: "ean_13", rawValue: value }];
      }
    }
    Object.defineProperty(window, "BarcodeDetector", {
      value: FakeBarcodeDetector,
      configurable: true,
      writable: true,
    });
  }, jan);
}
