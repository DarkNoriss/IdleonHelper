import type { QueueNote } from "@/shared/queue-note";

/** The dock's line for what is wrong with bringing the Autos back (#673). */
export const QUEUE_NOTE_TEXT: Record<QueueNote, string> = {
  "other-app":
    "another app that runs uses the same data folder: no Auto was brought back here, and what you start or stop here is not kept for the next start",
  "no-mark":
    "the app cannot tell whether another one uses its data folder: no Auto was brought back, and what you start or stop here is not kept for the next start",
  unreadable:
    "which Autos were on could not be read, so none was brought back; start them again from their pages",
  "backend-gone":
    'the app lost its backend and an Auto ended with it; it comes back at the next app start, unless you press "clear all"',
  "not-kept":
    "which Autos are on could not be written; the app tries again, and until then the next start may bring back what you turned off",
};
