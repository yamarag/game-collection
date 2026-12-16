import { browser, expect } from "@wdio/globals";

// タイトルバーの高さの上限。OS によって、指定した高さにタイトルバーを含むものと含まないものがある
const TITLE_BAR = 48;

describe("PC版のウィンドウ", () => {
  it("1280×800 で開き、小さい画面では画面に収まる大きさになる", async () => {
    const size = await browser.execute(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
      availWidth: window.screen.availWidth,
      availHeight: window.screen.availHeight,
    }));
    const height = Math.min(800, size.availHeight);

    expect(size.width).toBe(Math.min(1280, size.availWidth));
    expect(size.height).toBeLessThanOrEqual(height);
    expect(size.height).toBeGreaterThanOrEqual(height - TITLE_BAR);
  });
});
