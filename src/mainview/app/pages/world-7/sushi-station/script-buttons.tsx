import { RunBtn } from "@/components/terminal/run-btn";
import { spiceLabel } from "@/shared/sushi/alerts";
import { SHAKER_KINDS } from "@/shared/sushi/shakers";
import type { AdvisorSettings } from "./advisor";

/** The page's Scripts (ADR 0119, 0120). Cook runs until it is stopped or has nothing left to do. */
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
    {SHAKER_KINDS.map((kind) => (
      <RunBtn
        argsMatch={([of]) => of === kind}
        getArgs={() => [kind, settings]}
        isDevDefault={false}
        key={kind}
        label={spiceLabel(kind)}
        scriptId="world7.sushiStation.spice"
        secondary
        small
      />
    ))}
  </>
);
