import { PageHead } from "@/components/terminal";
import { RunBtn } from "@/components/terminal/run-btn";
import { useMainState } from "@/hooks/use-main-state";
import { useRawJsonStore } from "@/store/raw-json";
import { useUiPrefsStore } from "@/store/ui-prefs";
import { BOARD_LABEL } from "./board-action";
import { BUILDINGS_LABEL } from "./buildings-action";
import { COLLECT_LABEL } from "./collect-action";
import { ConstructionPage } from "./construction-page";
import { FLAGS_LABEL } from "./flags-action";
import type { RowButtons } from "./rows";
import { TRASH_LABEL } from "./trash-action";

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
  trash: (goal, list) => (
    <RunBtn
      argsMatch={([mode]) => mode === "trash"}
      getArgs={() => ["trash", goal, list]}
      isDevDefault={false}
      label={TRASH_LABEL}
      scriptId="world3.construction.construction"
      small
    />
  ),
  board: (goal) => (
    <RunBtn
      argsMatch={([mode]) => mode === "board"}
      getArgs={() => ["board", goal]}
      isDevDefault={false}
      label={BOARD_LABEL}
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
  const laying = useMainState("constructionBoard") ?? null;
  const setSettings = useUiPrefsStore((s) => s.setConstructionAuto);
  return (
    <>
      <PageHead path="world-3 / construction" title="construction" />
      <div className="flex flex-col gap-3">
        <ConstructionPage
          buttons={BUTTONS}
          goal={goal}
          jewelCogsSeen={jewelCogsSeen}
          laying={laying}
          onGoal={(next) => setSettings({ goal: next })}
          rawJson={rawJson}
        />
      </div>
    </>
  );
};

export default Construction;
