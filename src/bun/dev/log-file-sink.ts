import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  getLogs,
  type LogEntry,
  logger,
  subscribeToEntries,
} from "../utils/logger";

const LOG_FILE_NAME = "idleon-helper.log";

let unsubscribe: (() => void) | null = null;

/**
 * Where the dev log goes: `runtime.devLogDir` (the repo's `logs` folder, set
 * by electrobun.config.ts in the dev env), else userData `logs/`.
 */
export const devLogFilePath = (
  runtime: Record<string, unknown> | undefined,
  userDataDir: string
): { filePath: string; fallback: boolean } => {
  const devLogDir = runtime?.devLogDir;
  if (typeof devLogDir === "string" && devLogDir !== "") {
    return { filePath: path.join(devLogDir, LOG_FILE_NAME), fallback: false };
  }
  return {
    filePath: path.join(userDataDir, "logs", LOG_FILE_NAME),
    fallback: true,
  };
};

const formatEntry = (entry: LogEntry): string => {
  const timestamp = new Date(entry.timestamp).toISOString();
  const level = entry.level.toUpperCase();
  const scriptId = entry.scriptId ?? "global";
  return `[${timestamp}] [${level}] [${scriptId}] ${entry.message}\n`;
};

/**
 * Mirrors every log entry into `filePath`, truncated at start. Writes are
 * synchronous, one append per entry: Electrobun hard-exits on quit and on an
 * uncaught exception, which would cut off a stream's buffered tail.
 */
export const startLogFileSink = (filePath: string): void => {
  if (unsubscribe) {
    return;
  }

  try {
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, getLogs().map(formatEntry).join(""));

    unsubscribe = subscribeToEntries((entry) => {
      try {
        appendFileSync(filePath, formatEntry(entry));
      } catch (error) {
        // Stop first so the error line below is not written back here.
        stopLogFileSink();
        const message = error instanceof Error ? error.message : String(error);
        logger.error(`Log file sink write failed - ${message}`);
      }
    });

    logger.log(`Dev log file sink started - ${filePath}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    stopLogFileSink();
    logger.error(`Log file sink startup failed - ${message}`);
  }
};

/** Synchronous; there is nothing to flush. */
export const stopLogFileSink = (): void => {
  unsubscribe?.();
  unsubscribe = null;
};
