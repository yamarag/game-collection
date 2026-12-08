import type { LookupResponse } from "../../relay/src/api-types";
import { initialRegisterState, registerReducer, type RegisterState } from "./state";

const query = { jan: "4902370548495" };
const response: LookupResponse = {
  candidates: [],
  attempts: [{ source: "rakuten", status: "empty" }],
};

function searched(): RegisterState {
  return registerReducer(initialRegisterState("jan"), { type: "search", query });
}

test("探すと候補の段に進み、読み込み中になる", () => {
  expect(searched()).toMatchObject({ step: "candidates", mode: "jan", query, loading: true });
});

test("結果が届くと候補を持つ。古い問い合わせの結果は捨てる", () => {
  const state = searched();
  const done = registerReducer(state, { type: "results", query, response });
  expect(done).toMatchObject({ loading: false, response, error: null });
  const stale = registerReducer(state, { type: "results", query: { jan: "49123456" }, response });
  expect(stale).toBe(state);
});

test("失敗するとメッセージを持つ", () => {
  expect(registerReducer(searched(), { type: "failed", query, message: "x" })).toMatchObject({
    loading: false,
    error: "x",
  });
});

test("入力から戻ると候補に、候補から戻ると探すに戻る", () => {
  const candidates = registerReducer(searched(), { type: "results", query, response });
  const form = registerReducer(candidates, { type: "choose", candidate: null });
  expect(form.step).toBe("form");
  // 入力の段を開いた回数だけは戻さない（次に開く入力欄の番号を前と変えるため）
  expect(registerReducer(form, { type: "back" })).toEqual({ ...candidates, forms: 1 });
  expect(registerReducer(candidates, { type: "back" })).toMatchObject({
    step: "search",
    mode: "jan",
  });
});

test("探す段から手入力にすると、戻ると探す段に戻る", () => {
  const form = registerReducer(initialRegisterState("manual"), { type: "choose", candidate: null });
  expect(registerReducer(form, { type: "back" })).toMatchObject({ step: "search", mode: "manual" });
});

test("保存すると探す段に戻り、探し方は保ち、入力を作り直す回数を進める", () => {
  const form = registerReducer(searched(), { type: "choose", candidate: null });
  const saved = registerReducer(form, { type: "saved" });
  expect(saved).toEqual({ step: "search", mode: "jan", round: form.round + 1, forms: 1 });
});

test("入力に進むたびに入力欄を作り直す", () => {
  const a = registerReducer(searched(), { type: "choose", candidate: null });
  const back = registerReducer(a, { type: "back" });
  const b = registerReducer(back, { type: "choose", candidate: null });
  expect(a.step === "form" && b.step === "form" && a.formKey !== b.formKey).toBe(true);
});

test("同じ状態と操作からは同じ状態を返す（StrictMode で2回呼ばれても変わらない）", () => {
  const state = searched();
  const action = { type: "choose", candidate: null } as const;
  expect(registerReducer(state, action)).toEqual(registerReducer(state, action));
});

test("保存して次の登録に進んでも、入力欄の番号は前と違う", () => {
  const a = registerReducer(searched(), { type: "choose", candidate: null });
  const next = registerReducer(registerReducer(a, { type: "saved" }), { type: "search", query });
  const b = registerReducer(next, { type: "choose", candidate: null });
  expect(a.step === "form" && b.step === "form" && a.formKey !== b.formKey).toBe(true);
});

test("探し方を変える", () => {
  expect(
    registerReducer(initialRegisterState("jan"), { type: "mode", mode: "title" }),
  ).toMatchObject({ step: "search", mode: "title" });
});

test("探している間に手入力に進んでも、届いた結果を戻り先の候補に入れる", () => {
  const form = registerReducer(searched(), { type: "choose", candidate: null });
  const done = registerReducer(form, { type: "results", query, response });
  expect(done).toMatchObject({ step: "form", previous: { loading: false, response } });
  expect(registerReducer(done, { type: "back" })).toMatchObject({
    step: "candidates",
    loading: false,
    response,
  });
  const failed = registerReducer(form, { type: "failed", query, message: "x" });
  expect(failed).toMatchObject({ previous: { loading: false, error: "x" } });
});
