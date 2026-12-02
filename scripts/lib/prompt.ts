export const MIN_PASSWORD_LENGTH = 12;

export function validatePassword(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`パスワードは${MIN_PASSWORD_LENGTH}文字以上にしてください`);
  }
}

async function readLineFromStdin(): Promise<string> {
  const decoder = new TextDecoder();
  let buf = "";
  for await (const chunk of process.stdin) {
    buf += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
    const i = buf.indexOf("\n");
    if (i >= 0) return buf.slice(0, i).replace(/\r$/, "");
  }
  return buf.replace(/\r$/, "");
}

// 入力を画面に出さずに1行読む（TTYのraw mode）。
function promptHidden(label: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    process.stdout.write(label);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const finish = (fn: () => void) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", onData);
      process.stdout.write("\n");
      fn();
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") return finish(() => resolve(value));
        if (ch === "\u0003") return finish(() => reject(new Error("中断しました")));
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

export async function readPassword(argv: string[]): Promise<string> {
  let password: string;
  if (argv.includes("--password-stdin")) {
    password = await readLineFromStdin();
    validatePassword(password);
    return password;
  }
  if (!process.stdin.isTTY) {
    throw new Error("端末から実行するか、--password-stdin を指定してください");
  }
  password = await promptHidden("パスワード（12文字以上）: ");
  validatePassword(password);
  const again = await promptHidden("もう一度入力: ");
  if (again !== password) throw new Error("パスワードが一致しません");
  return password;
}

export function readEnvConfig(): { url: string; secretKey: string } {
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    throw new Error(".env.local に SUPABASE_URL と SUPABASE_SECRET_KEY を設定してください");
  }
  return { url, secretKey };
}

export function parseEmailArg(argv: string[], usage: string): string {
  const email = argv.find((a) => !a.startsWith("--"));
  if (!email) throw new Error(`使い方: ${usage}`);
  return email;
}
