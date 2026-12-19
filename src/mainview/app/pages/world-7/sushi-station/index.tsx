import { Tabs } from "@base-ui/react/tabs";
import { useState } from "react";
import { Block, PageHead, RunBtn, TermTabs } from "@/components/terminal";
import type { SushiMode } from "@/types/scripts";
import { UpgradeOptimizer } from "./upgrade-optimizer";

const SUSHI_BUTTONS = [
  { mode: "merge", label: "merge" },
  { mode: "wind", label: "wind" },
  { mode: "park", label: "park" },
] as const satisfies readonly { mode: SushiMode; label: string }[];

type ActiveTab = "scripts" | "optimizer";

const TABS = [
  { value: "scripts", label: "scripts" },
  { value: "optimizer", label: "optimizer" },
] as const satisfies readonly { value: ActiveTab; label: string }[];

const SushiStation = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>("scripts");

  return (
    <>
      <PageHead path="world-7 / sushi-station" title="sushi-station" />
      <TermTabs onValueChange={setActiveTab} tabs={TABS} value={activeTab}>
        <Tabs.Panel value="scripts">
          <Block
            note="opens the sushi station from anywhere, turns MOVE off and tier vision on, then reads the board from its tier labels and checks every drag against what it predicted. merge: merges every pair. wind: merges for heat of the east wind chains (needs it owned). park: sorts the board highest tier first, never merging."
            tag="script"
            title="sushi"
          >
            <div className="flex flex-wrap gap-2">
              {SUSHI_BUTTONS.map(({ mode, label }) => (
                <RunBtn
                  getArgs={() => [mode]}
                  key={mode}
                  label={label}
                  scriptId="world7.sushiStation.sushi"
                />
              ))}
            </div>
          </Block>
        </Tabs.Panel>
        <Tabs.Panel value="optimizer">
          <UpgradeOptimizer />
        </Tabs.Panel>
      </TermTabs>
    </>
  );
};

export default SushiStation;
