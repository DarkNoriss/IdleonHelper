import { RunBtn } from "@/components/terminal";
import { useMainState } from "@/hooks/use-main-state";
import { useRawJsonStore } from "@/store/raw-json";
import type { BuyButton } from "./buy-action";
import { MineheadPage } from "./minehead-page";
import { PageTop } from "./page-top";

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
      <MineheadPage
        buy={{ button: buyButton, isStopped }}
        measured={minehead?.measured ?? null}
        playButton={
          <RunBtn
            argsMatch={([mode]) => mode === "play"}
            getArgs={() => ["play"]}
            isDevDefault={false}
            label="play"
            scriptId="world7.minehead.minehead"
            small
          />
        }
        rawJson={rawJson}
        triesSeen={minehead?.triesSeen ?? null}
      />
    </>
  );
};

export default Minehead;
