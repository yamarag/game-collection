import { useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "@/auth/AuthProvider";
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

  if (!loading && session) return <Navigate to="/" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setFailed(false);
    let failedSignIn: boolean;
    try {
      const { error } = await client.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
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

  const idle = params.get("reason") === "idle";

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
