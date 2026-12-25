// Whether the Sushi Station's Daily step is due.
import { openSave, readNumber, readRecord } from "../../parsers/save-values";
import { decideDue, dueWords } from "../../shared/sushi/due";
import type { DueFacts, Told } from "./entry";

export const sushiDue = ({
  save,
  receivedAt,
  now,
  lastDoneAt,
}: DueFacts): Told | null => {
  const root = openSave(save)?.root;
  if (!root?.Sushi) {
    return null;
  }
  const seconds = readNumber(readRecord(root.TimeAway)?.ShopRestock);
  const resetAt = seconds === null ? null : receivedAt + seconds * 1000;
  return {
    parts: [
      {
        label: "Cycle",
        does: ["cycle"],
        ...dueWords(decideDue({ lastCycleAt: lastDoneAt, resetAt, now })),
        fromMemory: true,
        until: resetAt,
      },
    ],
    next:
      resetAt === null
        ? []
        : [
            {
              at: resetAt,
              what: "the daily reset",
              atMost: false,
              byRate: false,
            },
          ],
  };
};
