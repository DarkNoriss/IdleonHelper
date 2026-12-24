import { useMemo } from "react";
import { useAutoSettingsSync } from "@/hooks/use-auto-settings-sync";
import { useMainState } from "@/hooks/use-main-state";
import { ALL_JOBS } from "@/shared/research/due";
import { useUiPrefsStore } from "@/store/ui-prefs";
import type { AutoView } from "./auto-view";
import { researchSessionOf } from "./session-id";
import { useResearchCycles } from "./use-research-cycles";

/** Research Auto as the main process tells it, with the player's switches. A
 *  switch pressed counts from the next Run. */
export const useAutoView = (): AutoView => {
  const stored = useUiPrefsStore((s) => s.researchAuto);
  const setSwitches = useUiPrefsStore((s) => s.setResearchAuto);
  const switches = useMemo(() => ({ ...ALL_JOBS, ...stored }), [stored]);
  useAutoSettingsSync("world7.research.research", switches);
  const queue = useMainState("queue");
  const state = useMainState("researchAuto");
  const hidden = useMainState("researchHiddenPoints");
  const cycles = useResearchCycles();
  const session = researchSessionOf(queue?.queue ?? []);
  return useMemo(
    () => ({
      switches,
      onSwitch: (job, on) => setSwitches({ [job]: on }),
      isOn: session !== null,
      // Of an earlier start only what outlives it counts.
      state:
        state === null || session === null || state.sessionId === session
          ? state
          : {
              ...state,
              running: null,
              nextLookAt: null,
              lastRuns: null,
              formulaOff: null,
              failure: null,
            },
      hidden,
      cycles,
    }),
    [switches, setSwitches, session, state, hidden, cycles]
  );
};
