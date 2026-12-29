import { useMemo } from "react";
import { PageHead } from "@/components/terminal";
import { useTickingAge } from "@/hooks/use-ticking-age";
import { useGameData } from "@/providers/game-data-provider";
import { useConnectionStore } from "@/store/connection";
import { SUSHI_DEFAULTS, useUiPrefsStore } from "@/store/ui-prefs";
import { Advisor } from "./advisor";
import { ScriptButtons } from "./script-buttons";
import { useDoublerRanking } from "./use-doubler-ranking";
import { useNextSteps } from "./use-next-steps";

/** The page's settings from the ui-prefs store, unset keys at their defaults. */
const useSettings = () => {
  const stored = useUiPrefsStore((s) => s.sushiAuto);
  return useMemo(() => ({ ...SUSHI_DEFAULTS, ...stored }), [stored]);
};

const SushiStation = () => {
  const { sushiStation } = useGameData();
  const settings = useSettings();
  const setSettings = useUiPrefsStore((s) => s.setSushiAuto);
  const lastUpdated = useConnectionStore((s) => s.lastUpdated);
  const saveAgeMs = useTickingAge(lastUpdated);
  // Asked before the next steps: the worker answers in order, and the plan
  // takes far longer.
  const doublers = useDoublerRanking(sushiStation);
  const { plan, planning } = useNextSteps(sushiStation, settings);

  return (
    <>
      <PageHead path="world-7 / sushi-station" title="sushi-station" />
      <Advisor
        buttons={<ScriptButtons settings={settings} />}
        doublers={doublers}
        onSettings={setSettings}
        plan={plan}
        planning={planning}
        saveAgeMs={saveAgeMs}
        settings={settings}
        station={sushiStation}
      />
    </>
  );
};

export default SushiStation;
