import { PageHead } from "@/components/terminal";
import { RunBtn } from "@/components/terminal/run-btn";
import { useMainState } from "@/hooks/use-main-state";
import { useRawJsonStore } from "@/store/raw-json";
import { AUTO_LABEL } from "./auto-panel";
import { BUY_LABEL } from "./buy-action";
import { LENSES_LABEL } from "./lenses-action";
import { ResearchPage } from "./research-page";
import { SHAPES_LABEL } from "./shapes-action";
import { TRIP_LABEL } from "./trip-action";
import { useAutoView } from "./use-auto-view";

const Research = () => {
  const rawJson = useRawJsonStore((s) => s.rawJson);
  const seen = useMainState("researchTrip");
  const read = useMainState("researchRate");
  const additive = useMainState("researchAdditive");
  const auto = useAutoView();
  return (
    <>
      <PageHead path="world-7 / research" title="research" />
      <ResearchPage
        additive={additive}
        auto={auto}
        autoButton={
          <RunBtn
            argsMatch={([mode]) => mode === "auto"}
            getArgs={() => ["auto", auto.switches]}
            isDevDefault={false}
            label={AUTO_LABEL}
            scriptId="world7.research.research"
          />
        }
        buyButton={(list) => (
          <RunBtn
            argsMatch={([mode]) => mode === "buy"}
            disabled={list.length === 0}
            getArgs={() => ["buy", list]}
            isDevDefault={false}
            label={BUY_LABEL}
            scriptId="world7.research.research"
            small
          />
        )}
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
