// The page's side of the Auto sessions (#250, #254): the session list, the
// shown session's Cycle summaries, the live one, kept current as each Cycle
// summary is pushed.
import { useEffect, useState } from "react";
import { useMainState } from "@/hooks/use-main-state";
import { useNow } from "@/hooks/use-now";
import type { SessionInfo } from "@/shared/sessions";
import type { CycleSummary } from "@/shared/sushi/cycle-summary";
import { isMode, SUSHI_SCRIPT_ID } from "./auto-item";
import type { AutoSessionView } from "./session-panel";
import { sessionsWithSummary } from "./session-view";
import {
  listSushiSessions,
  onCycleSummary,
  readSushiSession,
} from "./sessions";

const NO_SUMMARIES: readonly CycleSummary[] = [];

export const useAutoSessions = (): AutoSessionView => {
  const queue = useMainState("queue");
  const liveCycle = useMainState("sushiAuto");
  const liveItem =
    queue?.queue.find(
      (i) => i.scriptId === SUSHI_SCRIPT_ID && isMode("auto")(i.args)
    ) ?? null;
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [read, setRead] = useState<Record<string, readonly CycleSummary[]>>({});
  const [picked, setPicked] = useState<string | null>(null);
  const now = useNow(liveItem !== null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const list = await listSushiSessions();
      if (alive) {
        setSessions(list);
      }
    };
    void load();
    const off = onCycleSummary((added) => {
      setSessions((list) => sessionsWithSummary(list, added));
      // A session not read yet is read whole from disk when shown.
      setRead((byId) => {
        const had = byId[added.sessionId];
        return had === undefined
          ? byId
          : { ...byId, [added.sessionId]: [...had, added.summary] };
      });
    });
    return () => {
      alive = false;
      off();
    };
  }, []);

  const liveId = liveItem?.itemId ?? null;
  const known = (id: string | null) =>
    id !== null && sessions.some((s) => s.id === id) ? id : null;
  const selectedId = known(picked) ?? known(liveId) ?? sessions[0]?.id ?? null;

  // Read each shown session once from disk; pushed summaries extend it.
  const toRead = [...new Set([selectedId, known(liveId)])]
    .filter((id): id is string => id !== null && read[id] === undefined)
    .join(" ");
  useEffect(() => {
    for (const id of toRead === "" ? [] : toRead.split(" ")) {
      void readSushiSession(id).then((summaries) =>
        setRead((byId) => ({ ...byId, [id]: summaries }))
      );
    }
  }, [toRead]);

  return {
    sessions,
    selectedId,
    summaries: (selectedId === null ? null : read[selectedId]) ?? NO_SUMMARIES,
    live:
      liveItem === null
        ? null
        : {
            id: liveItem.itemId,
            running: liveItem.status === "running",
            summaries: read[liveItem.itemId] ?? NO_SUMMARIES,
            // Only this session's: a Live Cycle of an older item never shows.
            liveCycle:
              liveCycle?.sessionId === liveItem.itemId ? liveCycle : null,
          },
    now,
    onSelect: setPicked,
  };
};
