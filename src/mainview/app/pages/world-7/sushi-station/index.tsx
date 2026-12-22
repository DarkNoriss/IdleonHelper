import { useEffect, useMemo } from "react";
import { PageHead, RunBtn } from "@/components/terminal";
import { DisabledHint } from "@/components/terminal/disabled-hint";
import { useMainState } from "@/hooks/use-main-state";
import { useTickingAge } from "@/hooks/use-ticking-age";
import { useUpgraderFreshnessGate } from "@/hooks/use-upgrader-freshness-gate";
import { rpc } from "@/lib/rpc";
import { useGameData } from "@/providers/game-data-provider";
import { useConnectionStore } from "@/store/connection";
import { SUSHI_AUTO_DEFAULTS, useUiPrefsStore } from "@/store/ui-prefs";
import type { SushiMode } from "@/types/scripts";
import { Advisor, type AdvisorButtonsContext } from "./advisor";
import { autoItemsToUpdate, isMode, SUSHI_SCRIPT_ID } from "./auto-item";
import { useRecentCycles } from "./sessions";
import { useAutoSessions } from "./use-auto-sessions";
import { useDoublerRanking } from "./use-doubler-ranking";
import { useNextSteps } from "./use-next-steps";

const SCRIPT_ID = SUSHI_SCRIPT_ID;

const MODE_BUTTONS = [
  "merge",
  "wind",
  "park",
] as const satisfies readonly SushiMode[];

/**
 * The mode buttons. `auto` queues Auto, which comes back Cycle after Cycle
 * until stopped (ADR 0012); the others run one mode of the Sushi Script once
 * with the Advisor's settings; `upgrade` buys the buy step's list once.
 */
const ModeButtons = ({ buys, windOwned, planning }: AdvisorButtonsContext) => {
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
    : planning
      ? "planning the buy list"
      : buys.length === 0
        ? "nothing to buy now"
        : null;

  return (
    <>
      <RunBtn
        argsMatch={isMode("auto")}
        getArgs={() => ["auto", settings]}
        label="auto"
        scriptId={SCRIPT_ID}
        small
      />
      {MODE_BUTTONS.map((mode) => {
        const hint =
          mode === "wind" && !windOwned
            ? "Heat of the East Wind is not owned (Save): use merge"
            : null;
        return (
          <DisabledHint disabled={hint !== null} key={mode} popover={hint}>
            <RunBtn
              argsMatch={isMode(mode)}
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
          argsMatch={isMode("upgrade")}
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

/** A settings change gives Auto's Queue item new args: its next Cycle takes them. */
const useAutoSettingsSync = (settings: ReturnType<typeof useSettings>) => {
  const queue = useMainState("queue");
  const items = queue === null ? [] : queue.queue;
  const stale = autoItemsToUpdate(items, settings).join(" ");
  useEffect(() => {
    for (const itemId of stale === "" ? [] : stale.split(" ")) {
      void rpc.request.queueUpdateArgs({ itemId, args: ["auto", settings] });
    }
  }, [stale, settings]);
};

const SushiStation = () => {
  const { sushiStation } = useGameData();
  const settings = useSettings();
  useAutoSettingsSync(settings);
  const setSettings = useUiPrefsStore((s) => s.setSushiAuto);
  const lastUpdated = useConnectionStore((s) => s.lastUpdated);
  const saveAgeMs = useTickingAge(lastUpdated);
  // Auto's Cycle summaries of the last day: the Knowledge rate (#253).
  const cycles = useRecentCycles();
  const session = useAutoSessions();
  // Asked before the next steps: the worker answers in order, and the plan
  // takes far longer.
  const doublers = useDoublerRanking(sushiStation, cycles);
  const { plan, planning } = useNextSteps(sushiStation, settings, cycles);

  return (
    <>
      <PageHead path="world-7 / sushi-station" title="sushi-station" />
      <Advisor
        buttons={ModeButtons}
        cycles={cycles}
        doublers={doublers}
        onSettings={setSettings}
        plan={plan}
        planning={planning}
        saveAgeMs={saveAgeMs}
        session={session}
        settings={settings}
        station={sushiStation}
      />
    </>
  );
};

export default SushiStation;
