import { BackupCard } from "./settings/BackupCard";
import { PlatformsCard } from "./settings/PlatformsCard";
import { SourcePriorityCard } from "./settings/SourcePriorityCard";

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-[980px] px-[max(3vw,16px)] pt-[18px] pb-20">
      <h2 className="mt-1.5 mb-[18px] text-[26px] font-medium">設定</h2>
      {/* 警告を見落とさないよう、バックアップの状態をいちばん上に置く */}
      <BackupCard />
      <SourcePriorityCard />
      <PlatformsCard />
    </div>
  );
}
