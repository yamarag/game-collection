import type { ReactNode } from "react";

// 設定画面の1枚のカード（見出し、説明、右上の操作、中身）
export function SettingsCard({
  title,
  lead,
  action,
  children,
}: {
  title: string;
  lead: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = `settings-${title}`;
  return (
    <section
      aria-labelledby={id}
      className="mb-[22px] rounded-2xl border bg-card px-[22px] py-5 max-[600px]:px-3.5 max-[600px]:py-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={id} className="text-[19px] font-medium">
            {title}
          </h3>
          <p className="mt-1 mb-3.5 text-[14.5px] text-muted-foreground">{lead}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
