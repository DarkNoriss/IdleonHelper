import type { FreezeNotice } from "@/shared/freeze";
import { clock, lasted } from "./clock";

/** The one line the dock shows for a notice (#480). */
export const noticeText = (notice: FreezeNotice): string => {
  switch (notice.kind) {
    case "ended":
      return [
        `${notice.scriptName} ended: the game froze at ${clock(notice.frozeAt)}.`,
        "About the last 30 s may be lost.",
        ...(notice.note === undefined ? [] : [notice.note]),
        "Start it again from its page.",
      ].join(" ");
    case "restarted":
      return `Game restarted at ${clock(notice.at)}, back after ${lasted(notice.tookMs)}, about ${lasted(notice.lostMs)} of play lost.`;
    case "stays-closed":
      return `The game restart was stopped at ${clock(notice.at)} after the app had closed the game: it stays closed.`;
  }
};
