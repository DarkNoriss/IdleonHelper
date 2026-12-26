import { Tabs } from "@base-ui/react/tabs";
import { useMemo, useState } from "react";
import { PageHead, TermTabs } from "@/components/terminal";
import { RunBtn } from "@/components/terminal/run-btn";
import { useMainState } from "@/hooks/use-main-state";
import { useGameData } from "@/providers/game-data-provider";
import { settingsOf } from "@/shared/alchemy/settings";
import { useRawJsonStore } from "@/store/raw-json";
import { useUiPrefsStore } from "@/store/ui-prefs";
import { AlchemyPage } from "./alchemy-page";
import { offToday, withUpgradesSeen } from "./seen-in-game";
import { AlchemyUpgradeTab } from "./upgrade";

type ActiveTab = "jobs" | "upgrade";

const TABS = [
  { value: "jobs", label: "jobs" },
  { value: "upgrade", label: "upgrade" },
] as const satisfies readonly { value: ActiveTab; label: string }[];

const JobsTab = () => {
  const { alchemy: saved, daily } = useGameData();
  const savedAt = useRawJsonStore((s) => s.parsedJson?.lastUpdated ?? null);
  const kept = useUiPrefsStore((s) => s.alchemyAuto);
  const setSettings = useUiPrefsStore((s) => s.setAlchemyAuto);
  // The same object until something in it changes, as the plan is asked by it.
  const settings = useMemo(() => settingsOf(kept), [kept]);
  const seen = useMainState("alchemyParticleUpgrades") ?? null;
  const pricesOff = useMainState("alchemyPricesOff") ?? [];
  const alchemy = useMemo(
    () => saved && withUpgradesSeen(saved, savedAt, seen),
    [saved, savedAt, seen]
  );
  return (
    <AlchemyPage
      alchemy={alchemy}
      buttons={{
        particles: (
          <RunBtn
            argsMatch={([mode]) => mode === "particles"}
            getArgs={() => ["particles", settings]}
            isDevDefault={false}
            label="Only this, once"
            scriptId="world2.alchemy.alchemy"
            small
          />
        ),
      }}
      onSettings={setSettings}
      pricesOff={offToday(
        pricesOff,
        savedAt,
        daily?.allowances[0]?.lostAt ?? null
      )}
      savedAt={savedAt}
      settings={settings}
    />
  );
};

const Alchemy = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>("jobs");

  return (
    <>
      <PageHead path="world-2 / alchemy" title="alchemy" />
      <TermTabs onValueChange={setActiveTab} tabs={TABS} value={activeTab}>
        <Tabs.Panel value="jobs">
          <JobsTab />
        </Tabs.Panel>
        <Tabs.Panel value="upgrade">
          <AlchemyUpgradeTab />
        </Tabs.Panel>
      </TermTabs>
    </>
  );
};

export default Alchemy;
