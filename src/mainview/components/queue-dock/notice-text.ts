import type { FreezeNotice } from "@/shared/freeze";
import { clock } from "./clock";

/** The one line the dock shows for a notice (#480). */
export const noticeText = (notice: FreezeNotice): string =>
  [
    `${notice.scriptName} ended: the game froze at ${clock(notice.frozeAt)}.`,
    "About the last 30 s may be lost.",
    ...(notice.note === undefined ? [] : [notice.note]),
    "Start it again from its page.",
  ].join(" ");
