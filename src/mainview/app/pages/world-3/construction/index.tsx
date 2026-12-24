import { PageHead } from "@/components/terminal";
import { RunBtn } from "@/components/terminal/run-btn";
import { useRawJsonStore } from "@/store/raw-json";
import { BUILDINGS_LABEL } from "./buildings-action";
import { ConstructionPage } from "./construction-page";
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
};

const Construction = () => {
  const rawJson = useRawJsonStore((s) => s.rawJson);
  return (
    <>
      <PageHead path="world-3 / construction" title="construction" />
      <div className="flex flex-col gap-3">
        <ConstructionPage buttons={BUTTONS} rawJson={rawJson} />
        <OldScripts />
      </div>
    </>
  );
};

export default Construction;
