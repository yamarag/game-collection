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
  return { api: createCollectionApi(client), platformId: platforms![0].id as string };
}

const unit = {
  condition: 4,
  hasBox: true,
  hasManual: false,
  hasAccessories: true,
  memo: "",
} as const;

async function registerWithPhotos() {
  const { api, platformId } = await setup();
  const { workId, editionId } = await api.registerSoftware({
    target: {
      kind: "new",
      title: "写真の編集",
      edition: {
        platformId,
        editionName: null,
        jan: null,
        imageKey: "img-a",
        source: "manual",
        sourceRef: null,
      },
    },
    copy: { format: "package", condition: 4, hasBox: true, hasManual: true, memo: "" },
    photoKeys: ["photo-1", "photo-2"],
  });
  const findCopy = async () => {
    const c = await api.fetchCollection();
    return c.works.find((w) => w.id === workId)!.editions[0].copies[0];
  };
  return { api, platformId, workId, editionId, findCopy };
}

test("updateCopy で写真を1枚外して1枚足すと、残った写真のあとに足した写真が並ぶ", async () => {
  const { api, findCopy } = await registerWithPhotos();
  const before = await findCopy();
  const [first, second] = before.photos!;
  await api.updateCopy(
    before.id,
    { format: "package", condition: 4, hasBox: true, hasManual: true, memo: "" },
    { removeIds: [first.id], addKeys: ["photo-3"] },
  );
  const after = await findCopy();
  expect(after.photos!.map((p) => p.imageKey)).toEqual([second.imageKey, "photo-3"]);
});

test("updateCopy でダウンロード版にすると、写真が0枚になる", async () => {
  const { api, findCopy } = await registerWithPhotos();
  const before = await findCopy();
  await api.updateCopy(before.id, { format: "download", memo: "" });
  const after = await findCopy();
  expect(after.format).toBe("download");
  expect(after.photos).toHaveLength(0);
});

test("代表の版の画像を外すと、作品の coverImageKey が次の版の画像になる", async () => {
  const { api, platformId, workId, editionId } = await registerWithPhotos();
  await api.registerSoftware({
    target: {
      kind: "work",
      workId,
      edition: {
        platformId,
        editionName: "別の版",
        jan: null,
        imageKey: "img-b",
        source: "manual",
        sourceRef: null,
      },
    },
    copy: { format: "download", memo: "" },
    photoKeys: [],
  });
  let work = (await api.fetchCollection()).works.find((w) => w.id === workId)!;
  expect(work.coverImageKey).toBe("img-a");
  await api.updateEdition(
    editionId,
    { platformId, editionName: null, jan: null },
    { kind: "set", imageKey: null },
  );
  work = (await api.fetchCollection()).works.find((w) => w.id === workId)!;
  expect(work.coverImageKey).toBe("img-b");
});

test("本体の写真を足し、機種の画像を差し替えられる", async () => {
  const { api, platformId } = await setup();
  const { modelId } = await api.registerConsole({
    target: {
      kind: "new",
      model: {
        platformId,
        modelNumber: "TEST-001",
        colorEdition: null,
        jan: null,
        imageKey: "img-old",
        source: "manual",
        sourceRef: null,
      },
    },
    unit,
    photoKeys: [],
  });
  const find = async () =>
    (await api.fetchCollection()).consoleModels.find((m) => m.id === modelId)!;
  const model = await find();
  await api.updateConsoleUnit(model.units[0].id, unit, { removeIds: [], addKeys: ["photo-u1"] });
  await api.updateConsoleModel(
    modelId,
    { platformId, modelNumber: "TEST-001", colorEdition: null, jan: null },
    { kind: "set", imageKey: "img-m" },
  );
  const after = await find();
  expect(after.units[0].photos!.map((p) => p.imageKey)).toEqual(["photo-u1"]);
  expect(after.imageKey).toBe("img-m");
});
