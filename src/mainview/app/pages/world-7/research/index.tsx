import { PageHead } from "@/components/terminal";
import { useRawJsonStore } from "@/store/raw-json";
import { ResearchPage } from "./research-page";
import { useFirstForecast } from "./research-session";

const Research = () => {
  const rawJson = useRawJsonStore((s) => s.rawJson);
  const onForecast = useFirstForecast();
  return (
    <>
      <PageHead path="world-7 / research" title="research" />
      <ResearchPage onForecast={onForecast} rawJson={rawJson} />
    </>
  );
};

export default Research;
