import { PageHead } from "@/components/terminal";
import { useRawJsonStore } from "@/store/raw-json";
import { ConstructionPage } from "./construction-page";
import { OldScripts } from "./old-scripts";

const Construction = () => {
  const rawJson = useRawJsonStore((s) => s.rawJson);
  return (
    <>
      <PageHead path="world-3 / construction" title="construction" />
      <div className="flex flex-col gap-3">
        <ConstructionPage rawJson={rawJson} />
        <OldScripts />
      </div>
    </>
  );
};

export default Construction;
