import { afterEach, expect, test } from "vitest";
import { createUser } from "../../scripts/create-user";
import { createCollectionApi } from "../../src/collection/api";
import { createUserTracker, secretKey, signedInClient, uniqueEmail, url } from "./helpers";

const password = "correct-horse-battery";
const users = createUserTracker();
afterEach(() => users.cleanup());

async function setup() {
  const email = uniqueEmail();
  const { userId } = await createUser({ url, secretKey, email, password });
  users.track(userId);
  const client = await signedInClient(email, password);
  const { data: platforms } = await client
    .from("platforms")
    .select("id")
    .order("sort_order")
    .limit(1);
  return { client, api: createCollectionApi(client), platformId: platforms![0].id as string };
}

const unit = {
  condition: 4,
  hasBox: true,
  hasManual: false,
  hasAccessories: true,
  memo: "",
} as const;

test("registerSoftware で作った作品・版・1本・写真が fetchCollection に出る", async () => {
  const { api, platformId } = await setup();
  const { workId, editionId } = await api.registerSoftware({
    target: {
      kind: "new",
      title: "結合テストの作品",
      edition: {
        platformId,
        editionName: null,
        jan: "4902370548495",
        imageKey: "img-1",
        source: "rakuten",
        sourceRef: "4902370548495",
      },
    },
    copy: { format: "package", condition: 4, hasBox: true, hasManual: true, memo: "" },
    photoKeys: ["photo-1", "photo-2"],
  });
  // 既存の版にもう1本
  await api.registerSoftware({
    target: { kind: "edition", editionId },
    copy: { format: "download", memo: "" },
    photoKeys: [],
  });

  const collection = await api.fetchCollection();
  const work = collection.works.find((w) => w.id === workId)!;
  expect(work.coverImageKey).toBe("img-1");
  const edition = work.editions[0];
  expect(edition).toMatchObject({
    id: editionId,
    jan: "4902370548495",
    imageKey: "img-1",
    source: "rakuten",
    sourceRef: "4902370548495",
  });
  expect(edition.copies).toHaveLength(2);
  const pkg = edition.copies.find((c) => c.format === "package")!;
  expect(pkg.photos!.map((p) => p.imageKey)).toEqual(["photo-1", "photo-2"]);
});

test("registerConsole で作った機種の情報・1台・写真が fetchCollection に出る", async () => {
  const { api, platformId } = await setup();
  const { modelId } = await api.registerConsole({
    target: {
      kind: "new",
      model: {
        platformId,
        modelNumber: "HEG-001",
        colorEdition: "ホワイト",
        jan: null,
        imageKey: "img-c",
        source: "manual",
        sourceRef: null,
      },
    },
    unit,
    photoKeys: ["cp-1"],
  });
  await api.registerConsole({ target: { kind: "model", modelId }, unit, photoKeys: [] });

  const collection = await api.fetchCollection();
  const model = collection.consoleModels.find((m) => m.id === modelId)!;
  expect(model.imageKey).toBe("img-c");
  expect(model.units).toHaveLength(2);
  expect(model.units.flatMap((u) => u.photos!.map((p) => p.imageKey))).toEqual(["cp-1"]);
});

test("fetchSourcePriority は user_settings の行がなければ既定の順", async () => {
  const { api } = await setup();
  expect(await api.fetchSourcePriority()).toEqual(["rakuten", "yahoo", "igdb"]);
});
