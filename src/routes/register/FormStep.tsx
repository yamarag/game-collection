import type { Candidate } from "../../../relay/src/api-types";
import type { Collection } from "@/collection/types";
import { Button } from "@/components/ui/button";

// Task 8 で入力欄と保存を作る
export function FormStep({
  onBack,
}: {
  candidate: Candidate | null;
  collection: Collection;
  onSaved: () => void;
  onBack: () => void;
}) {
  return (
    <div className="grid gap-4">
      <h3 className="text-lg font-medium">登録する内容</h3>
      <Button variant="outline" onClick={onBack}>
        戻る
      </Button>
    </div>
  );
}
