import { RunBtn } from "@/components/terminal/run-btn";
import type { AdvisorSettings } from "./advisor";

/** The page's Scripts (ADR 0119). Cook runs until it is stopped or has nothing left to do. */
export const ScriptButtons = ({ settings }: { settings: AdvisorSettings }) => (
  <>
    <RunBtn
      getArgs={() => [settings]}
      label="cook"
      scriptId="world7.sushiStation.cook"
      small
    />
    <RunBtn
      getArgs={() => [settings]}
      label="organize"
      scriptId="world7.sushiStation.organize"
      small
    />
    <RunBtn
      getArgs={() => [settings]}
      isDevDefault={false}
      label="upgrade"
      scriptId="world7.sushiStation.upgrade"
      small
    />
  </>
);
