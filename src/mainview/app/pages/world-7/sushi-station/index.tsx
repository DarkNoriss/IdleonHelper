import { useMemo } from "react";
import { PageHead, RunBtn } from "@/components/terminal";
import { DisabledHint } from "@/components/terminal/disabled-hint";
import { useTickingAge } from "@/hooks/use-ticking-age";
import { useUpgraderFreshnessGate } from "@/hooks/use-upgrader-freshness-gate";
import { useGameData } from "@/providers/game-data-provider";
import { useConnectionStore } from "@/store/connection";
import { SUSHI_AUTO_DEFAULTS, useUiPrefsStore } from "@/store/ui-prefs";
import type { SushiMode } from "@/types/scripts";
import { Advisor, type AdvisorButtonsContext } from "./advisor";

const SCRIPT_ID = "world7.sushiStation.sushi";

const MODE_BUTTONS = [
  "merge",
  "wind",
  "park",
] as const satisfies readonly SushiMode[];

/**
 * The mode buttons. Each runs one mode of the Sushi Script with the
 * Advisor's settings; `upgrade` buys the buy step's list once. Auto's own
 * button lands with Auto (#241).
 */
const ModeButtons = ({ buys, windOwned }: AdvisorButtonsContext) => {
  const settings = useSettings();
  const lastRunAt = useUiPrefsStore((s) => s.sushiUpgraderRun.lastRunAt);
  const setUpgraderRun = useUiPrefsStore((s) => s.setSushiUpgraderRun);
  const { dataIsStale } = useUpgraderFreshnessGate({
    scriptId: SCRIPT_ID,
    lastRunAt,
    setLastRunAt: (ms) => setUpgraderRun({ lastRunAt: ms }),
  });
  const upgradeHint = dataIsStale
    ? "waiting for the Save to show the last run's purchases"
    : buys.length === 0
      ? "nothing to buy now"
      : null;

  return (
    <>
      {MODE_BUTTONS.map((mode) => {
        const hint =
          mode === "wind" && !windOwned
            ? "Heat of the East Wind is not owned (Save): use merge"
            : null;
        return (
          <DisabledHint disabled={hint !== null} key={mode} popover={hint}>
            <RunBtn
              disabled={hint !== null}
              getArgs={() => [mode, settings]}
              label={mode}
              scriptId={SCRIPT_ID}
              small
            />
          </DisabledHint>
        );
      })}
      <DisabledHint disabled={upgradeHint !== null} popover={upgradeHint}>
        <RunBtn
          disabled={upgradeHint !== null}
          getArgs={() => ["upgrade", settings, buys]}
          label={`upgrade (${buys.length})`}
          scriptId={SCRIPT_ID}
          small
        />
      </DisabledHint>
    </>
  );
};

/** Auto's settings from the ui-prefs store, unset keys at their defaults. */
const useSettings = () => {
  const stored = useUiPrefsStore((s) => s.sushiAuto);
  return useMemo(() => ({ ...SUSHI_AUTO_DEFAULTS, ...stored }), [stored]);
};

const SushiStation = () => {
  const { sushiStation } = useGameData();
  const settings = useSettings();
  const setSettings = useUiPrefsStore((s) => s.setSushiAuto);
  const lastUpdated = useConnectionStore((s) => s.lastUpdated);
  const saveAgeMs = useTickingAge(lastUpdated);

  return (
    <>
      <PageHead path="world-7 / sushi-station" title="sushi-station" />
      <Advisor
        buttons={ModeButtons}
        onSettings={setSettings}
        saveAgeMs={saveAgeMs}
        settings={settings}
        station={sushiStation}
      />
    </>
  );
};

export default SushiStation;
