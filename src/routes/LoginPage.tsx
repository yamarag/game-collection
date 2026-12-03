import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "@/auth/AuthProvider";
import { isIdleLogout, markActivityNow, setIdleLogout } from "@/auth/idle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginPage() {
  const { client, session, loading } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);

  const idle = params.get("reason") === "idle";

  // 自動ログアウトが画面に反映されたら（session が null になったら）印を下ろす。この時点で
  // RequireAuth は印を読み終えているので、navigate と session の更新がどちらの順で描かれても理由が消えない。
  // 下ろした後にセッションが届けば（別のタブでの再ログインなど）、下の判定で / へ進む。
  const loggedOut = !loading && !session;
  useEffect(() => {
    if (idle && loggedOut) setIdleLogout(false);
  }, [idle, loggedOut]);

  // 自動ログアウトの実行中だけ、まだセッションが残っていても / へ戻さない（ログアウトが反映されれば上で印が下りる）
  if (!loading && session && !(idle && isIdleLogout())) return <Navigate to="/" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setFailed(false);
    // 前回の古い「最後の操作」が残っていると、ログイン直後に時間切れ扱いになる。
    // SIGNED_IN で RequireAuth が動き出す前に、今を最後の操作として書いておく。
    try {
      markActivityNow(window.localStorage);
    } catch {
      // localStorage が使えなくても続ける
    }
    let failedSignIn: boolean;
    try {
      const { error } = await client.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      failedSignIn = !!error;
    } catch {
      failedSignIn = true;
    }
    if (failedSignIn) {
      setFailed(true);
      setSubmitting(false);
      inFlight.current = false;
      return;
    }
    navigate("/", { replace: true });
  }

  return (
    <main className="flex min-h-svh items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardDescription>コレクション管理</CardDescription>
          <CardTitle>
            <h1 className="text-2xl font-medium">ログイン</h1>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="login-email">メールアドレス</Label>
              <Input
                id="login-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="login-password">パスワード</Label>
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="min-h-10 text-sm">
              {failed ? (
                <p role="alert" className="text-destructive">
                  メールアドレスかパスワードが違います
                </p>
              ) : idle ? (
                <p className="text-muted-foreground">1時間操作がなかったため、ログアウトしました</p>
              ) : null}
            </div>
            <Button type="submit" disabled={submitting}>
              ログイン
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
