import { Tabs } from "@base-ui/react/tabs";
import { useMemo, useState } from "react";
import { PageHead, TermTabs } from "@/components/terminal";
import { useGameData } from "@/providers/game-data-provider";
import { settingsOf } from "@/shared/alchemy/settings";
import { useRawJsonStore } from "@/store/raw-json";
import { useUiPrefsStore } from "@/store/ui-prefs";
import { AlchemyPage } from "./alchemy-page";
import { AlchemyUpgradeTab } from "./upgrade";

type ActiveTab = "jobs" | "upgrade";

const TABS = [
  { value: "jobs", label: "jobs" },
  { value: "upgrade", label: "upgrade" },
] as const satisfies readonly { value: ActiveTab; label: string }[];

const JobsTab = () => {
  const { alchemy } = useGameData();
  const savedAt = useRawJsonStore((s) => s.parsedJson?.lastUpdated ?? null);
  const kept = useUiPrefsStore((s) => s.alchemyAuto);
  const setSettings = useUiPrefsStore((s) => s.setAlchemyAuto);
  // The same object until something in it changes, as the plan is asked by it.
  const settings = useMemo(() => settingsOf(kept), [kept]);
  return (
    <AlchemyPage
      alchemy={alchemy}
      onSettings={setSettings}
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
