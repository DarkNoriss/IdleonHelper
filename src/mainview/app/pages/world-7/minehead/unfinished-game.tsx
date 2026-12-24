import { RunBtn } from "@/components/terminal";
import { useMainState } from "@/hooks/use-main-state";
import { UnfinishedNotice } from "./unfinished-notice";

/** An unfinished game and the way to end it, while the app knows of one. */
export const UnfinishedGame = () => (
  <UnfinishedNotice game={useMainState("minehead")?.unfinished ?? null}>
    <RunBtn
      argsMatch={([mode]) => mode === "finish"}
      getArgs={() => ["finish"]}
      label="finish"
      scriptId="world7.minehead.minehead"
      small
    />
  </UnfinishedNotice>
);
