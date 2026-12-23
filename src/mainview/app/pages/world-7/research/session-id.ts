import type { QueueItem } from "@/types/scripts";

/** The Research Script; its `auto` mode comes with #420. */
const RESEARCH_SCRIPT_ID: string = "world7.research.research";

/** The running Research session: the id of Research Auto's Queue item. */
export const researchSessionOf = (queue: readonly QueueItem[]): string | null =>
  queue.find(
    ({ scriptId, args }) =>
      scriptId === RESEARCH_SCRIPT_ID && args[0] === "auto"
  )?.itemId ?? null;
