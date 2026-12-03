import { followSystemTheme } from "./theme";

function fakeMedia(matches: boolean) {
  const listeners = new Set<() => void>();
  return {
    matches,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    change(next: boolean) {
      this.matches = next;
      listeners.forEach((listener) => listener());
    },
  };
}

function setup(matches: boolean) {
  const media = fakeMedia(matches);
  const root = document.createElement("div");
  const stop = followSystemTheme(root, media as unknown as MediaQueryList);
  return { media, root, stop };
}

describe("followSystemTheme", () => {
  it("OS がダークなら dark クラスを付ける", () => {
    const { root } = setup(true);
    expect(root.classList.contains("dark")).toBe(true);
  });

  it("OS がライトなら dark クラスを付けない", () => {
    const { root } = setup(false);
    expect(root.classList.contains("dark")).toBe(false);
  });

  it("OS の設定が変わったら追従する", () => {
    const { media, root } = setup(false);
    media.change(true);
    expect(root.classList.contains("dark")).toBe(true);
    media.change(false);
    expect(root.classList.contains("dark")).toBe(false);
  });

  it("戻り値を呼ぶと追従をやめる", () => {
    const { media, root, stop } = setup(false);
    stop();
    media.change(true);
    expect(root.classList.contains("dark")).toBe(false);
  });
});
