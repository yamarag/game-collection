// すばやく続けて操作したときを試す補助（イシュー #16）。
// Testing Library の操作は act で包まれ、毎回画面の更新を待ってしまうので、ここでは包まずに送る

/**
 * 操作を act で包まずに順に送る。操作の間には処理の区切り（マイクロタスク1つ）だけを挟む。
 * 人の操作はそれぞれ別の処理として届くので、それより間の短い、厳しめの条件になる
 */
export async function rapidly(actions: Array<() => void>): Promise<void> {
  const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  env.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    for (const [i, action] of actions.entries()) {
      if (i > 0) await Promise.resolve();
      action();
    }
  } finally {
    env.IS_REACT_ACT_ENVIRONMENT = true;
  }
}

/** 欄に値を入れて input イベントを送る（fireEvent は act で包むので使わない） */
export function typeNative(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
