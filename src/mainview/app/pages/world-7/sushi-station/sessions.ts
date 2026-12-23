// The view's side of the Auto sessions (#250); the session panel (#254)
// builds on these.

import { useEffect, useState } from "react";
import { onMessage, rpc } from "@/lib/rpc";
import type { SessionInfo } from "@/shared/sessions";
import type {
  CycleSummary,
  CycleSummaryAdded,
} from "@/shared/sushi/cycle-summary";
import {
  type CycleHistory,
  KNOWLEDGE_RATE_WINDOW_HOURS,
} from "@/shared/sushi/knowledge-rate";

/** Auto sessions kept on disk, newest first. */
export const listSushiSessions = (): Promise<SessionInfo[]> =>
  rpc.request.sushiSessionsList();

/** One Auto session's Cycle summaries in order (its id is the Queue item's). */
export const readSushiSession = (sessionId: string): Promise<CycleSummary[]> =>
  rpc.request.sushiSessionRead({ sessionId });

/** Each Cycle summary as it lands; returns the unsubscribe. */
export const onCycleSummary = (
  callback: (added: CycleSummaryAdded) => void
): (() => void) => onMessage("sushiCycleSummary", callback);

/**
 * The Cycle summaries of the Auto sessions that ran in the last 24 h (any
 * session), kept current as Cycles land: the Knowledge rate's Creations
 * (#253). Undefined until loaded (the rate then counts Cooks).
 */
export const useRecentCycles = (): CycleHistory | undefined => {
  const [cycles, setCycles] = useState<CycleHistory>();
  useEffect(() => {
    let live = true;
    const since = Date.now() - KNOWLEDGE_RATE_WINDOW_HOURS * 3_600_000;
    const load = async (): Promise<void> => {
      const sessions = (await listSushiSessions()).filter(
        (s) => s.end >= since
      );
      const summaries = (
        await Promise.all(sessions.map((s) => readSushiSession(s.id)))
      ).flat();
      if (live) {
        setCycles((now) => ({
          now: Date.now(),
          // Cycles pushed while loading stay.
          summaries: [...summaries, ...(now?.summaries ?? [])],
        }));
      }
    };
    load().catch(() => {});
    const off = onCycleSummary(({ summary }) =>
      setCycles((now) => ({
        now: Date.now(),
        summaries: [...(now?.summaries ?? []), summary],
      }))
    );
    return () => {
      live = false;
      off();
    };
  }, []);
  return cycles;
};
