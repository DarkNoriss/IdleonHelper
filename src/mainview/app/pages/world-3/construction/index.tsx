import { PageHead } from "@/components/terminal";
import { RunBtn } from "@/components/terminal/run-btn";
import { useMainState } from "@/hooks/use-main-state";
import { useRawJsonStore } from "@/store/raw-json";
import { useUiPrefsStore } from "@/store/ui-prefs";
import { BUILDINGS_LABEL } from "./buildings-action";
import { COLLECT_LABEL } from "./collect-action";
import { ConstructionPage } from "./construction-page";
import { FLAGS_LABEL } from "./flags-action";
import { OldScripts } from "./old-scripts";
import type { RowButtons } from "./rows";

const BUTTONS: RowButtons = {
  buildings: (levels) => (
    <RunBtn
      argsMatch={([mode]) => mode === "buildings"}
      getArgs={() => ["buildings", levels]}
      isDevDefault={false}
      label={BUILDINGS_LABEL}
      scriptId="world3.construction.construction"
      small
    />
  ),
  flags: (
    <RunBtn
      argsMatch={([mode]) => mode === "flags"}
      getArgs={() => ["flags"]}
      isDevDefault={false}
      label={FLAGS_LABEL}
      scriptId="world3.construction.construction"
      small
    />
  ),
  collect: (
    <RunBtn
      argsMatch={([mode]) => mode === "collect"}
      getArgs={() => ["collect"]}
      isDevDefault={false}
      label={COLLECT_LABEL}
      scriptId="world3.construction.construction"
      small
    />
  ),
};

const Construction = () => {
  const rawJson = useRawJsonStore((s) => s.rawJson);
  const { goal } = useUiPrefsStore((s) => s.constructionAuto);
  const jewelCogsSeen = useMainState("constructionJewelCogs") ?? null;
  const setSettings = useUiPrefsStore((s) => s.setConstructionAuto);
  return (
    <>
      <PageHead path="world-3 / construction" title="construction" />
      <div className="flex flex-col gap-3">
        <ConstructionPage
          buttons={BUTTONS}
          goal={goal}
          jewelCogsSeen={jewelCogsSeen}
          onGoal={(next) => setSettings({ goal: next })}
          rawJson={rawJson}
        />
        <OldScripts />
      </div>
    </>
  );
};

export default Construction;
