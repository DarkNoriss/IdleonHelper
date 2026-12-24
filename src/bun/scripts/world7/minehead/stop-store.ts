import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { errorMessage } from "@/shared/error-message";
import type { StopStore } from "./minehead-memory";

/** @param file - Where it is kept. Without one nothing is stopped; one that
 *   does not read counts as stopped, since a buy cannot be undone. */
export const createStopStore = (
  file: () => string,
  warn: (msg: string) => void
): StopStore => ({
  read: () => {
    try {
      const kept: unknown = JSON.parse(readFileSync(file(), "utf8"));
      const at = (kept as { stoppedAt?: unknown } | null)?.stoppedAt;
      return typeof at === "number" ? at : null;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        warn(`whether buying is stopped does not read: ${errorMessage(error)}`);
        return 0;
      }
      return null;
    }
  },
  write: (stoppedAt) => {
    try {
      mkdirSync(dirname(file()), { recursive: true });
      writeFileSync(file(), JSON.stringify({ stoppedAt }));
    } catch (error) {
      warn(`that buying is stopped was not kept: ${errorMessage(error)}`);
    }
  },
});
