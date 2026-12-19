// The view's side of the Auto sessions (#250); the session panel (#254)
// builds on these.

import { onMessage, rpc } from "@/lib/rpc";
import type {
  CycleSummary,
  CycleSummaryAdded,
  SessionInfo,
} from "@/shared/sushi/cycle-summary";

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
