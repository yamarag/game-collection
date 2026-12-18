import type { CollectionApi, SoftwareRegistration } from "@/collection/api";
import type { ImageCodec } from "@/images/resize";
import type { RelayApi } from "@/relay/client";
import type { ImportRow } from "./mapping";
import type { PlannedRow, RegisterTarget, ResolvedRow } from "./plan";
import { registerPlan, type RowProgress } from "./register";

const codec: ImageCodec = {
  decode: async () => ({ width: 100, height: 100, close: () => {} }),
  encode: async (_img, size) => new Blob([`${size.width}`], { type: "image/jpeg" }),
};

const row = (rowNumber: number, over: Partial<ImportRow> = {}): ImportRow => ({
  rowNumber,
  title: "星降る丘",
  platformId: "sw",
  jan: null,
  condition: 4,
  hasBox: true,
  hasManual: false,
  memo: "美品",
  count: 1,
  ...over,
});

const resolved = (over: Partial<ResolvedRow> = {}): ResolvedRow => ({
  title: "星降る丘",
  platformId: "sw",
  editionName: null,
  jan: "4902370548495",
  source: "yahoo",
  sourceRef: "y-1",
  imageUrl: null,
  ...over,
});

const planned = (
  rowNumber: number,
  target: RegisterTarget,
  over: Partial<ResolvedRow> = {},
): PlannedRow => ({
  rowNumber,
  resolved: resolved(over),
  action: { kind: "register", target },
  duplicate: null,
  similarWorks: [],
  sameWorkRow: null,
  rowWorks: [],
  crossPlatform: [],
});

// 偽の API では、版 e1 は作品 w1 のもの
const workOf = (editionId: string) => editionId.replace(/^e/, "w");

// 新しい版を作るたびに e1, e2, … を返す偽の API
function fakeApi(fail: (input: SoftwareRegistration) => boolean = () => false) {
  let n = 0;
  return {
    registerSoftware: vi.fn(async (input: SoftwareRegistration) => {
      if (fail(input)) throw new Error("保存できませんでした：だめ");
      if (input.target.kind === "edition")
        return { workId: workOf(input.target.editionId), editionId: input.target.editionId };
      n++;
      return { workId: `w${n}`, editionId: `e${n}` };
    }),
    // 購入予定の版（既存の版）への登録だけに使う
    registerPurchase: vi.fn(async (_itemId: string, input: SoftwareRegistration) => {
      if (input.target.kind !== "edition") throw new Error("購入予定の版ではありません");
      return { workId: workOf(input.target.editionId), editionId: input.target.editionId };
    }),
  };
}

function fakeRelay() {
  return {
    lookup: vi.fn(),
    fetchImage: vi.fn(async () => new Blob(["cover"], { type: "image/png" })),
    uploadImage: vi.fn(async () => "cover-key"),
    signImages: vi.fn(),
    backupStatus: vi.fn(),
  } satisfies RelayApi;
}

async function run(
  plan: PlannedRow[],
  rows: ImportRow[],
  opts: {
    api?: ReturnType<typeof fakeApi>;
    progress?: Record<number, RowProgress>;
    signal?: AbortSignal;
  } = {},
) {
  const api = opts.api ?? fakeApi();
  const relay = fakeRelay();
  const progress: Record<number, RowProgress> = { ...(opts.progress ?? {}) };
  await registerPlan({
    api: api as unknown as CollectionApi,
    relay,
    codec,
    plan,
    rows,
    progress,
    signal: opts.signal ?? new AbortController().signal,
    onProgress: (rowNumber, p) => {
      progress[rowNumber] = p;
    },
  });
  return { api, relay, progress, targets: api.registerSoftware.mock.calls.map(([i]) => i.target) };
}

test("本数2の新しい作品：1本目は new、2本目はその版に足す", async () => {
  const { api, targets, progress } = await run(
    [planned(2, { kind: "new" })],
    [row(2, { count: 2 })],
  );
  expect(targets).toEqual([
    {
      kind: "new",
      title: "星降る丘",
      edition: {
        platformId: "sw",
        editionName: null,
        jan: "4902370548495",
        imageKey: null,
        source: "yahoo",
        sourceRef: "y-1",
      },
    },
    { kind: "edition", editionId: "e1" },
  ]);
  expect(api.registerSoftware.mock.calls[0][0]).toMatchObject({
    copy: { format: "package", condition: 4, hasBox: true, hasManual: false, memo: "美品" },
    photoKeys: [],
  });
  expect(progress[2]).toEqual({
    registered: 2,
    editionId: "e1",
    workId: "w1",
    error: null,
    coverFailed: false,
    wishlistRemoved: false,
  });
});

test("既存の作品の別の版・既存の版への登録", async () => {
  const { targets } = await run(
    [
      planned(2, { kind: "work", workId: "w9", title: "星降る丘" }),
      planned(3, { kind: "edition", editionId: "e9", workTitle: "月" }),
    ],
    [row(2), row(3)],
  );
  expect(targets).toEqual([
    expect.objectContaining({ kind: "work", workId: "w9" }),
    { kind: "edition", editionId: "e9" },
  ]);
});

test("row の行は、最初の行が作った版に足す", async () => {
  const { targets } = await run(
    [planned(2, { kind: "new" }), planned(3, { kind: "row", rowNumber: 2 })],
    [row(2), row(3)],
  );
  expect(targets[1]).toEqual({ kind: "edition", editionId: "e1" });
});

test("最初の行が登録できなければ、row の行も登録しない", async () => {
  const api = fakeApi((input) => input.target.kind === "new");
  const { progress } = await run(
    [planned(2, { kind: "new" }), planned(3, { kind: "row", rowNumber: 2 })],
    [row(2), row(3)],
    { api },
  );
  expect(progress[3].error).toBe("2行目が登録できなかったため登録できません");
  expect(api.registerSoftware).toHaveBeenCalledTimes(1);
});

test("rowWork の行は、前の行が作った作品の別の版として登録する（イシュー #77）", async () => {
  const { targets, progress } = await run(
    [
      planned(2, { kind: "new" }),
      planned(3, { kind: "rowWork", rowNumber: 2 }, { editionName: "限定版", jan: null }),
    ],
    [row(2, { count: 2 }), row(3, { count: 2 })],
  );
  expect(targets).toEqual([
    expect.objectContaining({ kind: "new", title: "星降る丘" }),
    { kind: "edition", editionId: "e1" },
    {
      kind: "work",
      workId: "w1",
      edition: expect.objectContaining({ platformId: "sw", editionName: "限定版", jan: null }),
    },
    { kind: "edition", editionId: "e2" },
  ]);
  expect(progress[2].workId).toBe("w1");
});

test("前の行が登録できなければ rowWork の行も登録せず、やり直すと同じ作品に入る", async () => {
  let failing = true;
  const api = fakeApi((input) => failing && input.target.kind === "new");
  const plan = [
    planned(2, { kind: "new" }),
    planned(3, { kind: "rowWork", rowNumber: 2 }, { editionName: "限定版" }),
  ];
  const rows = [row(2), row(3)];
  const first = await run(plan, rows, { api });
  expect(first.progress[3].error).toBe("2行目が登録できなかったため登録できません");
  expect(api.registerSoftware).toHaveBeenCalledTimes(1);

  failing = false;
  const second = await run(plan, rows, { api, progress: first.progress });
  expect(second.targets.slice(1)).toEqual([
    expect.objectContaining({ kind: "new" }),
    expect.objectContaining({ kind: "work", workId: "w1" }),
  ]);
  expect(second.progress[3].error).toBeNull();
});

test("候補の画像は新しい版を作るときだけ取り込む", async () => {
  const { relay, targets } = await run(
    [planned(2, { kind: "new" }, { imageUrl: "https://img.test/1.jpg" })],
    [row(2, { count: 2 })],
  );
  expect(relay.fetchImage).toHaveBeenCalledTimes(1);
  expect(relay.fetchImage).toHaveBeenCalledWith("https://img.test/1.jpg");
  expect(targets[0]).toMatchObject({ edition: { imageKey: "cover-key" } });
});

test("未決定・飛ばす行は登録しない", async () => {
  const { api } = await run(
    [
      { ...planned(2, { kind: "new" }), action: { kind: "skip", reason: "飛ばす" } },
      { ...planned(3, { kind: "new" }), action: { kind: "unresolved" } },
    ],
    [row(2), row(3)],
  );
  expect(api.registerSoftware).not.toHaveBeenCalled();
});

test("1行が失敗しても次の行へ進み、error を記録する", async () => {
  const api = fakeApi((input) => input.target.kind === "new" && input.target.title === "月");
  const { progress } = await run(
    [planned(2, { kind: "new" }, { title: "月" }), planned(3, { kind: "new" })],
    [row(2), row(3)],
    { api },
  );
  expect(progress[2]).toEqual({
    registered: 0,
    editionId: null,
    workId: null,
    error: "保存できませんでした：だめ",
    coverFailed: false,
    wishlistRemoved: false,
  });
  expect(progress[3]).toMatchObject({ registered: 1, error: null });
});

test("やり直し：registered が 1 の本数2の行は、残りの1本だけをその版に足す", async () => {
  const { targets, progress } = await run([planned(2, { kind: "new" })], [row(2, { count: 2 })], {
    progress: {
      2: {
        registered: 1,
        editionId: "e7",
        workId: "w7",
        error: "保存できませんでした：だめ",
        coverFailed: false,
        wishlistRemoved: false,
      },
    },
  });
  expect(targets).toEqual([{ kind: "edition", editionId: "e7" }]);
  expect(progress[2]).toEqual({
    registered: 2,
    editionId: "e7",
    workId: "w7",
    error: null,
    coverFailed: false,
    wishlistRemoved: false,
  });
});

test("登録し終えた行はやり直さない", async () => {
  const { api } = await run([planned(2, { kind: "new" })], [row(2)], {
    progress: {
      2: {
        registered: 1,
        editionId: "e7",
        workId: "w7",
        error: null,
        coverFailed: false,
        wishlistRemoved: false,
      },
    },
  });
  expect(api.registerSoftware).not.toHaveBeenCalled();
});

test("中断したら次の1本の前で止まる", async () => {
  const controller = new AbortController();
  const api = fakeApi();
  api.registerSoftware.mockImplementationOnce(async () => {
    controller.abort();
    return { workId: "w1", editionId: "e1" };
  });
  const { progress } = await run([planned(2, { kind: "new" })], [row(2, { count: 3 })], {
    api,
    signal: controller.signal,
  });
  expect(api.registerSoftware).toHaveBeenCalledTimes(1);
  expect(progress[2].registered).toBe(1);
});

test("購入予定の版への登録：1本目は registerPurchase で外し、2本目からはその版に足す", async () => {
  const { api, targets, progress } = await run(
    [planned(2, { kind: "edition", editionId: "e9", workTitle: "星降る丘", wishlistItemId: "i1" })],
    [row(2, { count: 2 })],
  );
  expect(api.registerPurchase).toHaveBeenCalledTimes(1);
  expect(api.registerPurchase).toHaveBeenCalledWith(
    "i1",
    expect.objectContaining({ target: { kind: "edition", editionId: "e9" } }),
  );
  expect(targets).toEqual([{ kind: "edition", editionId: "e9" }]);
  expect(progress[2]).toEqual({
    registered: 2,
    editionId: "e9",
    workId: "w9",
    error: null,
    coverFailed: false,
    wishlistRemoved: true,
  });
});

test("やり直し：購入予定から外した後の残りの本数は、その版に足すだけ", async () => {
  const { api, targets, progress } = await run(
    [planned(2, { kind: "edition", editionId: "e9", workTitle: "星降る丘", wishlistItemId: "i1" })],
    [row(2, { count: 2 })],
    {
      progress: {
        2: {
          registered: 1,
          editionId: "e9",
          workId: "w9",
          error: "だめ",
          coverFailed: false,
          wishlistRemoved: true,
        },
      },
    },
  );
  expect(api.registerPurchase).not.toHaveBeenCalled();
  expect(targets).toEqual([{ kind: "edition", editionId: "e9" }]);
  expect(progress[2]).toMatchObject({ registered: 2, wishlistRemoved: true });
});

test("購入予定の版に外せずに失敗したら、外したことにしない", async () => {
  const api = fakeApi();
  api.registerPurchase.mockRejectedValueOnce(new Error("見つかりませんでした"));
  const { progress } = await run(
    [planned(2, { kind: "edition", editionId: "e9", workTitle: "星降る丘", wishlistItemId: "i1" })],
    [row(2)],
    { api },
  );
  expect(progress[2]).toEqual({
    registered: 0,
    editionId: null,
    workId: null,
    error: "見つかりませんでした",
    coverFailed: false,
    wishlistRemoved: false,
  });
});

test("wishlistItemId のない既存の版への登録は、購入予定から外さない", async () => {
  const { api, progress } = await run(
    [planned(2, { kind: "edition", editionId: "e9", workTitle: "月" })],
    [row(2)],
  );
  expect(api.registerPurchase).not.toHaveBeenCalled();
  expect(api.registerSoftware).toHaveBeenCalledTimes(1);
  expect(progress[2]).toMatchObject({ registered: 1, wishlistRemoved: false });
});

test("同じ購入予定の版の最初の行が失敗したら、後の行の登録で購入予定から外す", async () => {
  const api = fakeApi();
  api.registerPurchase.mockRejectedValueOnce(new Error("つながりませんでした"));
  const { progress } = await run(
    [
      planned(2, { kind: "edition", editionId: "e9", workTitle: "星降る丘", wishlistItemId: "i1" }),
      planned(3, { kind: "edition", editionId: "e9", workTitle: "星降る丘" }),
    ],
    [row(2), row(3, { count: 2 })],
    { api },
  );
  expect(api.registerPurchase).toHaveBeenCalledTimes(2);
  expect(api.registerPurchase).toHaveBeenLastCalledWith("i1", expect.anything());
  expect(api.registerSoftware).toHaveBeenCalledTimes(1);
  expect(progress[2]).toMatchObject({ registered: 0, wishlistRemoved: false });
  expect(progress[3]).toMatchObject({ registered: 2, wishlistRemoved: true });
});

test("やり直し：後の行で購入予定から外した後は、最初の行も版に足すだけ", async () => {
  const { api, targets } = await run(
    [
      planned(2, { kind: "edition", editionId: "e9", workTitle: "星降る丘", wishlistItemId: "i1" }),
      planned(3, { kind: "edition", editionId: "e9", workTitle: "星降る丘" }),
    ],
    [row(2), row(3)],
    {
      progress: {
        2: {
          registered: 0,
          editionId: null,
          workId: null,
          error: "だめ",
          coverFailed: false,
          wishlistRemoved: false,
        },
        3: {
          registered: 1,
          editionId: "e9",
          workId: "w9",
          error: null,
          coverFailed: false,
          wishlistRemoved: true,
        },
      },
    },
  );
  expect(api.registerPurchase).not.toHaveBeenCalled();
  expect(targets).toEqual([{ kind: "edition", editionId: "e9" }]);
});
