import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures";

const DRAGON = "ﾄﾞﾗｺﾞﾝ・クエスト外伝 風の章";

test("見本の作品が一覧に出る", async ({ page }) => {
  await page.goto("/");
  const shelf = page.getByRole("list", { name: "棚" });
  await expect(shelf).toContainText("星降る丘のレーサー");
  await expect(shelf).toContainText("海底都市アトラ");
  // 購入予定にだけある作品は、所持品の一覧に出ない
  await expect(shelf).not.toContainText("ドットの冒険 64");
});

test("検索と絞り込みでしぼれる", async ({ page, isMobile }) => {
  await page.goto("/");
  const shelf = page.getByRole("list", { name: "棚" });
  const sidebar = page.getByRole("complementary", { name: "絞り込み" });
  const sheet = page.getByRole("dialog", { name: "絞り込み" });
  await expect(shelf).toContainText("星降る丘のレーサー");

  // 題名は半角カナ。全角で探しても見つかる
  await page.getByRole("searchbox", { name: "タイトルで探す" }).fill("ドラゴン");
  await expect(shelf.getByRole("link")).toHaveCount(1);
  await expect(shelf).toContainText(DRAGON);

  let filters = sidebar;
  if (isMobile) {
    // 幅の狭い画面では左メニューを出さず、開いてすぐ棚が見える。条件は「絞り込み」のシートで選ぶ
    await expect(sidebar).toBeHidden();
    await expect(shelf.getByRole("link").first()).toBeInViewport();
    // すべり出す動きの最初（いちばん下）で止めても、シートはタブの上に出ない。
    // 動きはシートが DOM に入ったときから進み、負荷が高いと最初のフレームが 0.2 秒より遅れて、
    // animationstart やフレームを待つ間に終わってしまう（#99）。DOM に入った直後、
    // 1フレームも進まないうちにつかまえて止める
    const coveredAtStart = await page.evaluate(
      () =>
        new Promise<{ animated: boolean; covered: boolean }>((resolve) => {
          const observer = new MutationObserver(() => {
            const el = document.querySelector('[role="dialog"]');
            if (!el) return;
            observer.disconnect();
            const animations = el.getAnimations();
            for (const a of animations) {
              a.pause();
              a.currentTime = 0;
            }
            const nav = document.querySelector('nav[aria-label="タブ"]')!.getBoundingClientRect();
            const hit = document.elementFromPoint(nav.left + nav.width / 2, nav.top + 10);
            for (const a of animations) a.finish();
            resolve({ animated: animations.length > 0, covered: !!hit && el.contains(hit) });
          });
          observer.observe(document.body, { childList: true, subtree: true });
          const button = [...document.querySelectorAll("button")].find(
            (b) => b.getAttribute("aria-label") === "絞り込み",
          );
          button!.click();
        }),
    );
    expect(coveredAtStart).toEqual({ animated: true, covered: false });
    await expect(sheet).toBeVisible();
    // 動きが終わってから位置を測る
    await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    // シートは下のタブの上に置き、タブ（上の枠線を含む）と重ならない
    const sheetBox = await sheet.boundingBox();
    // シートが開いている間、外側は支援技術から隠れる（aria-hidden）ので includeHidden で探す
    const tabsBox = await page
      .getByRole("navigation", { name: "タブ", includeHidden: true })
      .boundingBox();
    expect(sheetBox!.y + sheetBox!.height).toBeLessThanOrEqual(tabsBox!.y);
    // タブの高さ（上の枠線を含む）は CSS の変数 1か所で決め、シートもそこから置く。
    // シートの下の端はタブの上の端にぴったり付く（Playwright の画面は safe-area が 0）
    const tabBarHeight = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--tab-bar-height"),
    );
    expect(tabBarHeight).toBe(`${tabsBox!.height}px`);
    expect(sheetBox!.y + sheetBox!.height).toBeCloseTo(tabsBox!.y, 1);
    // 中身は画面より長く、シートの中だけが縦に動く。それでも「◯作品を見る」は画面内にある
    const scrollsInside = await sheet.evaluate((el) => {
      const body = [...el.querySelectorAll("*")].find(
        (e) => getComputedStyle(e).overflowY === "auto",
      );
      return !!body && body.scrollHeight > body.clientHeight;
    });
    expect(scrollsInside).toBe(true);
    await expect(sheet.getByRole("button", { name: "1作品を見る" })).toBeInViewport();
    filters = sheet;
  } else {
    await expect(page.getByRole("button", { name: /^絞り込み/ })).toBeHidden();
  }

  // 検索と機種の絞り込みをかけ合わせる。シートを開いている間、後ろの棚は支援技術から
  // 隠れる（aria-hidden）が、チェックするとすぐ変わるので includeHidden で確かめる
  const behind = page.getByRole("list", { name: "棚", includeHidden: true });
  await filters.getByRole("checkbox", { name: "PlayStation 4", exact: true }).click();
  await expect(behind.getByRole("link", { includeHidden: true })).toHaveCount(1);
  await expect(behind).toContainText(DRAGON);

  await filters.getByRole("checkbox", { name: "PlayStation 4", exact: true }).click();
  await filters.getByRole("checkbox", { name: "Nintendo Switch", exact: true }).click();
  await expect(page.getByText("条件に合うものはありません")).toBeVisible();

  if (isMobile) {
    await sheet.getByRole("button", { name: "0作品を見る" }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("button", { name: "絞り込み（1件）" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Nintendo Switchを外す" })).toBeVisible();
    await expect(shelf).toHaveCount(0);
  }
});

test("幅が 600px 近くでも、並び順と作品数は探す欄の下の同じ行に並ぶ", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "幅の狭い画面だけの並び");
  await page.setViewportSize({ width: 560, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("list", { name: "棚" })).toBeVisible();
  const search = await page.getByRole("searchbox", { name: "タイトルで探す" }).boundingBox();
  const sort = await page.locator('[aria-label="並び順"]').boundingBox();
  const total = await page.getByText(/^\d+作品$/).boundingBox();
  expect(sort!.y).toBeGreaterThan(search!.y + search!.height - 1);
  expect(Math.abs(total!.y + total!.height / 2 - (sort!.y + sort!.height / 2))).toBeLessThan(2);
});

test.describe("iPhone の幅の、絞り込みのシート（#74）", () => {
  test.beforeEach(async ({ page, isMobile }) => {
    test.skip(!isMobile, "シートは幅の狭い画面だけにある");
    await page.goto("/");
    await expect(page.getByRole("list", { name: "棚" })).toBeVisible();
    await page.getByRole("button", { name: "絞り込み" }).click();
    const sheet = page.getByRole("dialog", { name: "絞り込み" });
    await expect(sheet).toBeVisible();
    await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  });

  test("閉じるときは下へすべり下り、すべる途中もタブに重ならない", async ({ page }) => {
    // 閉じる動きの最後で止めると、シートは開いていたときより下にあり、それでもタブの上に出ない。
    // #99 と同じく、閉じ始めた直後（1フレームも進まないうち）につかまえて止める
    const coveredAtEnd = await page.evaluate(
      () =>
        new Promise<{ animated: boolean; movedDown: boolean; covered: boolean }>((resolve) => {
          const el = document.querySelector('[role="dialog"]')!;
          const openTop = el.getBoundingClientRect().top;
          const observer = new MutationObserver(() => {
            observer.disconnect();
            // 閉じる動きがなければ、シートはすぐ DOM から外れる
            const animations = el.isConnected ? el.getAnimations() : [];
            for (const a of animations) {
              a.pause();
              a.currentTime = Number(a.effect!.getComputedTiming().endTime) - 1;
            }
            const nav = document.querySelector('nav[aria-label="タブ"]')!.getBoundingClientRect();
            const hit = document.elementFromPoint(nav.left + nav.width / 2, nav.top + 10);
            const movedDown = el.getBoundingClientRect().top > openTop + 100;
            for (const a of animations) a.finish();
            resolve({
              animated: animations.length > 0,
              movedDown,
              covered: !!hit && el.contains(hit),
            });
          });
          observer.observe(document.body, {
            attributes: true,
            attributeFilter: ["data-state"],
            childList: true,
            subtree: true,
          });
          el.querySelector<HTMLButtonElement>('button[aria-label="閉じる"]')!.click();
        }),
    );
    expect(coveredAtEnd).toEqual({ animated: true, movedDown: true, covered: false });
    await expect(page.getByRole("dialog", { name: "絞り込み" })).toBeHidden();
  });

  test("OS で動きを減らす設定のときは、閉じるとすぐ消える", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const removedAtOnce = await page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          const el = document.querySelector('[role="dialog"]')!;
          const observer = new MutationObserver(() => {
            observer.disconnect();
            resolve(!el.isConnected);
          });
          observer.observe(document.body, {
            attributes: true,
            attributeFilter: ["data-state"],
            childList: true,
            subtree: true,
          });
          el.querySelector<HTMLButtonElement>('button[aria-label="閉じる"]')!.click();
        }),
    );
    expect(removedAtOnce).toBe(true);
  });

  test("開いたまま下のタブを押すと、シートを閉じて1回でそのタブに移る", async ({ page }) => {
    // シートが開いている間、外側は支援技術から隠れる（aria-hidden）ので includeHidden で探す
    await page
      .getByRole("navigation", { name: "タブ", includeHidden: true })
      .getByRole("link", { name: "検索", includeHidden: true })
      .tap({ timeout: 3_000 });
    await expect(page).toHaveURL((url) => url.pathname === "/search");
    await expect(page.getByRole("dialog", { name: "絞り込み" })).toBeHidden();
  });
});

test("iPhone の幅で、絞り込みのシート以外の Radix の部品を開いている間は、下のタブは押せない", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "下のタブは幅の狭い画面だけにある");
  // 登録の「タイトル」の機種の選択欄（Radix の Select）。幕がないので、選択肢の一覧が短ければタブが見えている。
  // 開いている間、Radix は body を押せなくし、外側を押すと一覧が閉じるだけになる。タブを押せるように
  // するのは絞り込みのシートを開いている間だけ（#74）なので、ここではタブも押せないまま
  await page.goto("/register");
  await page
    .getByRole("radiogroup", { name: "探し方" })
    .getByRole("radio", { name: "タイトル" })
    .click();
  await page.getByRole("combobox", { name: "機種（任意）" }).click();
  await expect(page.getByRole("listbox")).toBeVisible();
  // 見本データでは一覧がタブの上まで伸びて重なり、押して確かめられないので、押せるかどうかを直接見る
  const pointerEvents = await page
    .getByRole("navigation", { name: "タブ", includeHidden: true })
    .evaluate((el) => getComputedStyle(el).pointerEvents);
  expect(pointerEvents).toBe("none");
});

test("詳細が開ける", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("searchbox", { name: "タイトルで探す" }).fill("ドラゴン");
  await page.getByRole("list", { name: "棚" }).getByRole("link").first().click();

  await expect(page).toHaveURL(/\/works\//);
  await expect(page.getByRole("heading", { name: DRAGON })).toBeVisible();
  const main = page.getByRole("main");
  await expect(main).toContainText("PlayStation 4");
  await expect(main).toContainText("リマスター版");
  await expect(main).toContainText("スーパーファミコン");
});

test("詳細から「戻る」と一覧の条件が戻り、「進む」と詳細に戻る（#117）", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  const shelf = page.getByRole("list", { name: "棚" });
  await expect(shelf).toContainText("海底都市アトラ");

  // 幅の狭い画面では、条件はシートで選び、閉じてから棚を触る
  const withFilters = async (use: (filters: Locator) => Promise<void>) => {
    if (!isMobile) return use(page.getByRole("complementary", { name: "絞り込み" }));
    await page.getByRole("button", { name: /^絞り込み/ }).click();
    const sheet = page.getByRole("dialog", { name: "絞り込み" });
    await use(sheet);
    await sheet.getByRole("button", { name: "閉じる" }).click();
    await expect(sheet).toBeHidden();
  };
  const platform = (filters: Locator, name: string) =>
    filters.getByRole("checkbox", { name, exact: true });
  const newest = page.getByRole("radio", { name: "登録が新しい順" });
  // 既定のタイトル順なら「カートでGO!」が先に来るので、並び順が戻らなければ気づける
  const expected = [
    /Nintendo Switch ホワイト/,
    /しずかな灯台/,
    /カートでGO! ワールドツアー/,
    /ネオンシティ・ランナーズ/,
    /星降る丘のレーサー/,
  ];

  await withFilters(async (filters) => {
    await platform(filters, "Nintendo Switch").click();
    await platform(filters, "Steam（PC）").click();
  });
  await newest.click();
  await expect(shelf.getByRole("link")).toHaveText(expected);
  const listUrl = page.url();
  const params = new URL(listUrl).searchParams;
  expect(params.get("platform")?.split(",")).toHaveLength(2);
  expect(params.get("sort")).toBe("newest");

  await shelf.getByRole("link", { name: /星降る丘のレーサー/ }).click();
  const heading = page.getByRole("heading", { name: "星降る丘のレーサー" });
  await expect(heading).toBeVisible();
  await expect(shelf).toHaveCount(0);
  const detailUrl = page.url();
  expect(new URL(detailUrl).pathname).toMatch(/^\/works\//);

  await page.goBack();
  await expect(page).toHaveURL(listUrl);
  await expect(shelf.getByRole("link")).toHaveText(expected);
  await expect(newest).toBeChecked();
  await withFilters(async (filters) => {
    await expect(platform(filters, "Nintendo Switch")).toBeChecked();
    await expect(platform(filters, "Steam（PC）")).toBeChecked();
    await expect(filters.getByRole("checkbox", { checked: true })).toHaveCount(2);
  });

  await page.goForward();
  await expect(page).toHaveURL(detailUrl);
  await expect(heading).toBeVisible();
  await expect(shelf).toHaveCount(0);
});
