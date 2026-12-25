import { useMemo } from "react";
import { useAutoSettingsSync } from "@/hooks/use-auto-settings-sync";
import { useMainState } from "@/hooks/use-main-state";
import { ALL_JOBS } from "@/shared/minehead/due";
import { useUiPrefsStore } from "@/store/ui-prefs";
import { type AutoView, mineheadSessionOf } from "./auto-view";
import { useMineheadCycles } from "./use-minehead-cycles";

/** Minehead Auto as the main process tells it, with the player's switches. A
 *  switch pressed counts from the next Run. */
export const useAutoView = (): AutoView => {
  const stored = useUiPrefsStore((s) => s.mineheadAuto);
  const setSwitches = useUiPrefsStore((s) => s.setMineheadAuto);
  const switches = useMemo(() => ({ ...ALL_JOBS, ...stored }), [stored]);
  useAutoSettingsSync("world7.minehead.minehead", switches);
  const queue = useMainState("queue");
  const state = useMainState("mineheadAuto");
  const cycles = useMineheadCycles();
  const session = mineheadSessionOf(queue?.queue ?? []);
  return useMemo(
    () => ({
      switches,
      onSwitch: (job, on) => setSwitches({ [job]: on }),
      isOn: session !== null,
      state: session !== null && state?.sessionId === session ? state : null,
      cycles,
    }),
    [switches, setSwitches, session, state, cycles]
  );
};
