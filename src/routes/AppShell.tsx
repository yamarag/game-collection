import type { ReactNode } from "react";

export function AppShell({ children }: { children?: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b px-6 py-3">
        <h1 className="text-2xl font-medium">コレクション</h1>
      </header>
      <main className="p-6">{children}</main>
    </div>
  );
}
