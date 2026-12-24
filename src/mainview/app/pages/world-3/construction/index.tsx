import { PageHead } from "@/components/terminal";
import { useRawJsonStore } from "@/store/raw-json";
import { useUiPrefsStore } from "@/store/ui-prefs";
import { ConstructionPage } from "./construction-page";
import { OldScripts } from "./old-scripts";

const Construction = () => {
  const rawJson = useRawJsonStore((s) => s.rawJson);
  const { goal } = useUiPrefsStore((s) => s.constructionAuto);
  const setSettings = useUiPrefsStore((s) => s.setConstructionAuto);
  return (
    <>
      <PageHead path="world-3 / construction" title="construction" />
      <div className="flex flex-col gap-3">
        <ConstructionPage
          goal={goal}
          onGoal={(next) => setSettings({ goal: next })}
          rawJson={rawJson}
        />
        <OldScripts />
      </div>
    </>
  );
};

export default Construction;
