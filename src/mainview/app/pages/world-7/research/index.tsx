import { PageHead } from "@/components/terminal";
import { RunBtn } from "@/components/terminal/run-btn";
import { useMainState } from "@/hooks/use-main-state";
import { useRawJsonStore } from "@/store/raw-json";
import { LENSES_LABEL } from "./lenses-action";
import { ResearchPage } from "./research-page";
import { useFirstForecast } from "./research-session";
import { TRIP_LABEL } from "./trip-action";

const Research = () => {
  const rawJson = useRawJsonStore((s) => s.rawJson);
  const onForecast = useFirstForecast();
  const seen = useMainState("researchTrip");
  const read = useMainState("researchRate");
  return (
    <>
      <PageHead path="world-7 / research" title="research" />
      <ResearchPage
        lensesButton={
          <RunBtn
            argsMatch={([mode]) => mode === "lenses"}
            getArgs={() => ["lenses"]}
            label={LENSES_LABEL}
            scriptId="world7.research.research"
            small
          />
        }
        onForecast={onForecast}
        rawJson={rawJson}
        read={read}
        seen={seen}
        tripButton={
          <RunBtn
            argsMatch={([mode]) => mode === "observations"}
            getArgs={() => ["observations"]}
            label={TRIP_LABEL}
            scriptId="world7.research.research"
            small
          />
        }
      />
    </>
  );
};

export default Research;
