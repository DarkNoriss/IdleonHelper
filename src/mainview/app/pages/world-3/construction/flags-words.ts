// The Flags row in words.
import { timeToOpen } from "./cog-words";
import type { ConstructionGlance } from "./glance";
import { newBoard, withPlannedHours } from "./plan-words";
import type { BoardPlanState } from "./use-board-plan";
import { count, SIDE_COLUMNS_LOCKED, SIDE_COLUMNS_UNKNOWN } from "./words";

export const unreadText = ({ unreadLocks }: ConstructionGlance): string =>
  `Of ${count(unreadLocks.length, "Cog slot")} the Save does not say whether ${unreadLocks.length === 1 ? "it is" : "they are"} open`;

/** Why there is nothing for a Flag to do now; null when there is, or may be. */
export const nothingToFill = ({
  locks,
  unreadLocks,
  sideColumnsOpen,
}: ConstructionGlance): string | null => {
  if (unreadLocks.length > 0 || locks.some(({ takesFlag }) => takesFlag)) {
    return null;
  }
  if (locks.length === 0) {
    return "Every Cog slot is open";
  }
  return sideColumnsOpen === false
    ? "Every Cog slot of the Cog board is open"
    : null;
};

export const flagsText = (glance: ConstructionGlance): string => {
  const { locks, unreadLocks } = glance;
  const full = locks.filter((lock) => lock.full && lock.hasFlag).length;
  if (full > 0) {
    return `${count(full, "Flag is", "Flags are")} full: open the Cog tab in the game, what ${full === 1 ? "it takes" : "they take"} in until then is lost`;
  }
  return (
    nothingToFill(glance) ??
    (locks.length > 0
      ? `${count(locks.length, "Cog slot is", "Cog slots are")} locked`
      : `${count(unreadLocks.length, "Cog slot")} cannot be read`)
  );
};

export const flagsMore = (
  glance: ConstructionGlance,
  plan: BoardPlanState
): string => {
  const { flags, locks, sideColumnsOpen } = glance;
  if (nothingToFill(glance) !== null) {
    return locks.length === 0
      ? "Flags have nothing left to fill"
      : SIDE_COLUMNS_LOCKED;
  }
  const next = locks.find(
    ({ full, hours }) => !full && hours !== null && Number.isFinite(hours)
  );
  const after = newBoard(plan);
  const planned = after ? withPlannedHours(glance, after) : null;
  const then = planned?.locks.find(({ slot }) => slot === next?.slot);
  return [
    `${count(flags.standing, "Flag stands", "Flags stand")}`,
    flags.notPlaced > 0 ? `${flags.notPlaced} not placed` : "",
    flags.unread > 0 ? `${flags.unread} cannot be read` : "",
    next
      ? `the next opens in ${timeToOpen(glance, next)}${planned && then ? `, with the plan ${timeToOpen(planned, then)}` : ""}`
      : "",
    sideColumnsOpen === null ? SIDE_COLUMNS_UNKNOWN : "",
  ]
    .filter((part) => part !== "")
    .join(" · ");
};
