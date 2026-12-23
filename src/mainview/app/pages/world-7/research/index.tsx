import { PageHead } from "@/components/terminal";
import { useRawJsonStore } from "@/store/raw-json";
import { ResearchPage } from "./research-page";

const Research = () => {
  const rawJson = useRawJsonStore((s) => s.rawJson);
  return (
    <>
      <PageHead path="world-7 / research" title="research" />
      <ResearchPage rawJson={rawJson} />
    </>
  );
};

export default Research;
