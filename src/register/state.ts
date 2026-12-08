// 登録画面の段（探す → 候補 → 入力）。保存したら探す段に戻る（連続登録）
import type { Candidate, LookupResponse } from "../../relay/src/api-types";
import type { LookupRequest } from "@/relay/client";

export type SearchMode = "camera" | "jan" | "title" | "manual";

type Common = {
  mode: SearchMode;
  round: number;
  /** これまでに入力の段を開いた回数。入力の段の formKey に使う（戻ったり保存したりしても減らさない） */
  forms: number;
};
export type CandidatesState = Common & {
  step: "candidates";
  query: LookupRequest;
  response: LookupResponse | null;
  error: string | null;
  loading: boolean;
};
export type RegisterState =
  | (Common & { step: "search" })
  | CandidatesState
  | (Common & {
      step: "form";
      /** null は手入力 */
      candidate: Candidate | null;
      /** 入力欄を作り直すための番号（前回の入力内容を引き継がない） */
      formKey: number;
      /** 戻る先の候補。探す段から手入力に来たときは null */
      previous: CandidatesState | null;
    });

export type RegisterAction =
  | { type: "mode"; mode: SearchMode }
  | { type: "search"; query: LookupRequest }
  | { type: "results"; query: LookupRequest; response: LookupResponse }
  | { type: "failed"; query: LookupRequest; message: string }
  | { type: "choose"; candidate: Candidate | null }
  | { type: "back" }
  | { type: "saved" };

export const initialRegisterState = (mode: SearchMode): RegisterState => ({
  step: "search",
  mode,
  round: 0,
  forms: 0,
});

export function registerReducer(state: RegisterState, action: RegisterAction): RegisterState {
  const { mode, round, forms } = state;
  switch (action.type) {
    case "mode":
      return { step: "search", mode: action.mode, round, forms };
    case "search":
      return {
        step: "candidates",
        mode,
        round,
        forms,
        query: action.query,
        response: null,
        error: null,
        loading: true,
      };
    case "results":
    case "failed": {
      const settle = (c: CandidatesState): CandidatesState =>
        action.type === "results"
          ? { ...c, loading: false, response: action.response, error: null }
          : { ...c, loading: false, error: action.message };
      if (state.step === "candidates" && state.query === action.query) return settle(state);
      // 探している間に手入力へ進んだときは、戻り先の候補に結果を入れる
      if (state.step === "form" && state.previous?.query === action.query) {
        return { ...state, previous: settle(state.previous) };
      }
      // 探し直した後に届いた古い結果は捨てる
      return state;
    }
    case "choose":
      return {
        step: "form",
        mode,
        round,
        forms: forms + 1,
        candidate: action.candidate,
        formKey: forms + 1,
        previous: state.step === "candidates" ? state : null,
      };
    case "back":
      // 戻り先の候補は入力の段を開く前の状態なので、開いた回数だけ今のものにする
      if (state.step === "form" && state.previous) return { ...state.previous, forms };
      return { step: "search", mode, round, forms };
    case "saved":
      return { step: "search", mode, round: round + 1, forms };
  }
}
