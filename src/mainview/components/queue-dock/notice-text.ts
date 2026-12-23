import type { FreezeNotice } from "@/shared/freeze";

const clock = (at: number): string => {
  const d = new Date(at);
  return [d.getHours(), d.getMinutes()]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
};

/** The one line the dock shows for a notice (#480). */
export const noticeText = (notice: FreezeNotice): string =>
  [
    `${notice.scriptName} ended: the game froze at ${clock(notice.frozeAt)}.`,
    "About the last 30 s may be lost.",
    ...(notice.note === undefined ? [] : [notice.note]),
    "Start it again from its page.",
  ].join(" ");
