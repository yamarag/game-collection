import type { Platform } from "@/collection/types";

export function PlatformBadge({ platform }: { platform: Platform }) {
  return (
    <span
      title={platform.name}
      style={{ background: `var(--pf-${platform.color})` }}
      className="inline-flex h-5 flex-none items-center rounded-md px-[7px] text-xs font-medium tracking-[0.02em] text-white"
    >
      {platform.shortLabel}
    </span>
  );
}
