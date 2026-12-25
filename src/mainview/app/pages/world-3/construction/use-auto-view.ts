import { useEffect, useMemo, useState } from "react";
import { useAutoSettingsSync } from "@/hooks/use-auto-settings-sync";
import { useMainState } from "@/hooks/use-main-state";
import { onMessage, rpc } from "@/lib/rpc";
import {
  type ConstructionSession,
  newestSessions,
} from "@/shared/construction/cycle-summary";
import {
  type ConstructionSettings,
  settingsOf,
} from "@/shared/construction/settings";
import { useUiPrefsStore } from "@/store/ui-prefs";
import type { ScriptMap } from "@/types/scripts";
import type { AutoView } from "./auto-view";

const SCRIPT_ID: keyof ScriptMap = "world3.construction.construction";

/** The last Construction Cycles, kept current as they end. */
const useSessions = (): readonly ConstructionSession[] => {
  const [sessions, setSessions] = useState<readonly ConstructionSession[]>([]);
  useEffect(() => {
    let live = true;
    rpc.request.constructionCyclesList().then(
      (kept) => {
        if (live) {
          setSessions((now) => newestSessions([...now, ...kept]));
        }
      },
      (error: unknown) => {
        console.error("Failed to read the past Construction Cycles:", error);
      }
    );
    const off = onMessage("constructionCycleAdded", ({ sessionId, summary }) =>
      setSessions((now) =>
        newestSessions([...now, { sessionId, cycles: [summary] }])
      )
    );
    return () => {
      live = false;
      off();
    };
  }, []);
  return sessions;
};

/** Construction Auto as the main process tells it, with the player's settings.
 *  A switch pressed counts from the next Run. */
export const useAutoView = (): {
  auto: AutoView;
  settings: ConstructionSettings;
} => {
  const stored = useUiPrefsStore((s) => s.constructionAuto);
  const setSettings = useUiPrefsStore((s) => s.setConstructionAuto);
  const settings = useMemo(() => settingsOf(stored), [stored]);
  useAutoSettingsSync(SCRIPT_ID, settings);
  const queue = useMainState("queue");
  const state = useMainState("constructionAuto") ?? null;
  const huntState = useMainState("constructionHunt") ?? null;
  const sessions = useSessions();
  const sessionOf = (mode: "auto" | "hunt"): string | null =>
    queue?.queue.find(
      ({ scriptId, args }) => scriptId === SCRIPT_ID && args[0] === mode
    )?.itemId ?? null;
  const session = sessionOf("auto");
  const huntSession = sessionOf("hunt");
  const auto = useMemo<AutoView>(
    () => ({
      switches: settings.switches,
      onSwitch: (job, on) =>
        setSettings({ switches: { ...settings.switches, [job]: on } }),
      isOn: session !== null,
      state: state?.sessionId === session ? state : null,
      sessions,
      hunt: {
        isSwitchedOn: settings.hunt === true,
        onSwitch: (on) => setSettings({ hunt: on }),
        isOn: huntSession !== null,
        state:
          huntSession === null || huntState?.sessionId === huntSession
            ? huntState
            : null,
      },
    }),
    [settings, setSettings, session, state, sessions, huntSession, huntState]
  );
  return { auto, settings };
};
