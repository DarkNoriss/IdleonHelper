import { useEffect, useMemo, useState } from "react";
import { useAutoSettingsSync } from "@/hooks/use-auto-settings-sync";
import { useMainState } from "@/hooks/use-main-state";
import { onMessage, rpc } from "@/lib/rpc";
import {
  type AlchemySession,
  newestSessions,
} from "@/shared/alchemy/cycle-summary";
import type { AlchemySettings } from "@/shared/alchemy/settings";
import { useUiPrefsStore } from "@/store/ui-prefs";
import type { ScriptMap } from "@/types/scripts";
import type { AutoView } from "./auto-view";

const SCRIPT_ID: keyof ScriptMap = "world2.alchemy.alchemy";

/** The last Alchemy Cycles, kept current as they end. */
const useSessions = (): readonly AlchemySession[] => {
  const [sessions, setSessions] = useState<readonly AlchemySession[]>([]);
  useEffect(() => {
    let live = true;
    rpc.request.alchemyCyclesList().then(
      (kept) => {
        if (live) {
          setSessions((now) => newestSessions([...now, ...kept]));
        }
      },
      (error: unknown) => {
        console.error("Failed to read the past Alchemy Cycles:", error);
      }
    );
    const off = onMessage("alchemyCycleAdded", ({ sessionId, summary }) =>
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

/** Alchemy Auto as the main process tells it. A setting changed counts from the
 *  next Run. `settings` must keep its identity while unchanged. */
export const useAutoView = (settings: AlchemySettings): AutoView => {
  const setSettings = useUiPrefsStore((s) => s.setAlchemyAuto);
  useAutoSettingsSync(SCRIPT_ID, settings);
  const queue = useMainState("queue");
  const state = useMainState("alchemyAuto") ?? null;
  const sessions = useSessions();
  const session =
    queue?.queue.find(
      ({ scriptId, args }) => scriptId === SCRIPT_ID && args[0] === "auto"
    )?.itemId ?? null;
  return useMemo<AutoView>(
    () => ({
      switches: settings.switches,
      onSwitch: (job, on) =>
        setSettings({ switches: { ...settings.switches, [job]: on } }),
      isOn: session !== null,
      state: state?.sessionId === session ? state : null,
      sessions,
    }),
    [settings, setSettings, session, state, sessions]
  );
};
