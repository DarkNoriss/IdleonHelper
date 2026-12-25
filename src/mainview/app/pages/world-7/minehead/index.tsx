import { RunBtn } from "@/components/terminal";
import { useMainState } from "@/hooks/use-main-state";
import { useRawJsonStore } from "@/store/raw-json";
import { MineheadPage } from "./minehead-page";
import { PageTop } from "./page-top";

const Minehead = () => {
  const rawJson = useRawJsonStore((s) => s.rawJson);
  const minehead = useMainState("minehead");
  const game = minehead?.unfinished ?? null;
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
