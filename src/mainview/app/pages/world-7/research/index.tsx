import { PageHead } from "@/components/terminal";
import { RunBtn } from "@/components/terminal/run-btn";
import { useMainState } from "@/hooks/use-main-state";
import { isSaveKept, useConnectionStore } from "@/store/connection";
import { useRawJsonStore } from "@/store/raw-json";
import { BUY_LABEL } from "./buy-action";
import { LENSES_LABEL } from "./lenses-action";
import { ResearchPage } from "./research-page";
import { SHAPES_LABEL } from "./shapes-action";
import { TRIP_LABEL } from "./trip-action";

const Research = () => {
  const rawJson = useRawJsonStore((s) => s.rawJson);
  const isKept = useConnectionStore(isSaveKept);
  const seen = useMainState("researchTrip");
  const read = useMainState("researchRate");
  const hidden = useMainState("researchHiddenPoints");
  return (
    <>
      <PageHead path="world-7 / research" title="research" />
      <ResearchPage
        buyButton={
          <RunBtn
            argsMatch={([mode]) => mode === "buy"}
            getArgs={() => ["buy"]}
            isDevDefault={false}
            label={BUY_LABEL}
            scriptId="world7.research.research"
            small
          />
        }
        hidden={hidden}
        isKept={isKept}
        lensesButton={
          <RunBtn
            argsMatch={([mode]) => mode === "lenses"}
            getArgs={() => ["lenses"]}
            label={LENSES_LABEL}
            scriptId="world7.research.research"
            small
          />
        }
        rawJson={rawJson}
        read={read}
        seen={seen}
        shapesButton={
          <RunBtn
            argsMatch={([mode]) => mode === "shapes"}
            getArgs={() => ["shapes"]}
            label={SHAPES_LABEL}
            scriptId="world7.research.research"
            small
          />
        }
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
