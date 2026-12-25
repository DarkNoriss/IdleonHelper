import { RunBtn } from "@/components/terminal";
import { useMainState } from "@/hooks/use-main-state";
import { useRawJsonStore } from "@/store/raw-json";
import { AutoPanel } from "./auto-panel";
import type { BuyButton } from "./buy-action";
import { MineheadPage } from "./minehead-page";
import { PageTop } from "./page-top";
import { PastCycles } from "./past-cycles";
import { useAutoView } from "./use-auto-view";

const buyButton: BuyButton = (list) => (
  <RunBtn
    argsMatch={([mode]) => mode === "buy"}
    disabled={list === null}
    getArgs={() => ["buy", [...(list ?? [])]]}
    isDevDefault={false}
    label="buy this list"
    scriptId="world7.minehead.minehead"
    small
  />
);

const Minehead = () => {
  const rawJson = useRawJsonStore((s) => s.rawJson);
  const minehead = useMainState("minehead");
  const auto = useAutoView();
  const game = minehead?.unfinished ?? null;
  const isStopped = (minehead?.buyingStoppedAt ?? null) !== null;
  return (
    <>
      <PageTop
        finish={(look) => (
          <RunBtn
            argsMatch={([mode]) => mode === "finish"}
            getArgs={() => ["finish"]}
            label="finish"
            scriptId="world7.minehead.minehead"
            secondary={look === "secondary"}
            small
          />
        )}
        game={game}
      />
      <AutoPanel
        auto={auto}
        button={
          <RunBtn
            argsMatch={([mode]) => mode === "auto"}
            getArgs={() => ["auto", auto.switches]}
            isDevDefault={false}
            label="start Minehead Auto"
            scriptId="world7.minehead.minehead"
          />
        }
      />
      <MineheadPage
        {...minehead}
        auto={auto}
        buy={{ button: buyButton, isStopped }}
        playButton={
          <RunBtn
            argsMatch={([mode]) => mode === "play"}
            getArgs={() => ["play"]}
            isDevDefault={false}
            label="play"
            scriptId="world7.minehead.minehead"
            secondary
            small
          />
        }
        rawJson={rawJson}
      />
      <PastCycles cycles={auto.cycles} />
    </>
  );
};

export default Minehead;
