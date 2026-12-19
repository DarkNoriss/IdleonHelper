import path from "node:path";
import { BuildConfig, Utils } from "electrobun/bun";
import { version } from "../../../package.json";
import { errorMessage } from "../../shared/error-message";
import type { ScriptMap } from "../../types/scripts";
import { queueEngine } from "../queue/index";
import { saveHolder } from "../save/save-holder";
import { getState, setState } from "../state-hub";
import { logger, transcriptPathFor } from "../utils/index";
import {
  type CommandServer,
  type RegisteredScript,
  type RunOptions,
  startCommandServer,
} from "./command-server";
import {
  devLogFilePath,
  startLogFileSink,
  stopLogFileSink,
} from "./log-file-sink";
import {
  panicExit,
  registerPanicHotkey,
  unregisterPanicHotkey,
} from "./panic-exit";

let commandServer: CommandServer | null = null;

/** `record: true` records into `<userData>/recordings/<scriptId>/<time>`. */
const recordingFolder = (
  scriptId: string,
  record: RunOptions["record"]
): string | undefined => {
  if (typeof record === "string") {
    return path.resolve(record);
  }
  if (!record) {
    return undefined;
  }
  const time = new Date().toISOString().replace(/[:.]/g, "-");
  return path.join(Utils.paths.userData, "recordings", scriptId, time);
};

/**
 * Starts the dev-only tooling: the repo-root log file, the command server and
 * the Ctrl+Shift+Q panic hotkey. The caller gates this on `isDevBuild()`.
 */
export const startDevTools = (scripts: RegisteredScript[]): void => {
  const { filePath, fallback } = devLogFilePath(
    BuildConfig.getSync().runtime,
    Utils.paths.userData
  );
  startLogFileSink(filePath);
  if (fallback) {
    logger.warn(
      "dev: runtime.devLogDir is missing from the build config; logging to userData"
    );
  }

  try {
    commandServer = startCommandServer({
      dataDir: Utils.paths.userData,
      version,
      actions: {
        scripts: () => scripts,
        run: (scriptId, args, { record, adhoc }) => {
          const fallbackArgs = getState("scriptConfigs")[scriptId] ?? [];
          const recordTo = recordingFolder(scriptId, record);
          const { itemId } = (
            adhoc ? queueEngine.runAdhoc : queueEngine.enqueue
          )(
            scriptId as keyof ScriptMap,
            args ?? fallbackArgs,
            recordTo === undefined ? {} : { recordTo }
          );
          return {
            itemId,
            transcriptPath: transcriptPathFor(itemId),
            ...(recordTo === undefined ? {} : { recordingPath: recordTo }),
          };
        },
        cancel: (itemId) => {
          const snapshot = queueEngine.get();
          const exists =
            snapshot.queue.some((i) => i.itemId === itemId) ||
            snapshot.runningItem?.itemId === itemId ||
            queueEngine.isAdhocRunning(itemId);
          queueEngine.remove(itemId);
          return exists;
        },
        panic: panicExit,
        status: () => ({ ...queueEngine.get(), adhoc: queueEngine.adhoc() }),
        probe: queueEngine.runProbe,
        transcriptPath: transcriptPathFor,
        save: saveHolder.latest,
      },
    });
    setState("devServer", { port: commandServer.port, armed: true });
    logger.log(
      `dev: command server listening on 127.0.0.1:${commandServer.port}`
    );
  } catch (error) {
    logger.error(`dev: command server startup failed - ${errorMessage(error)}`);
  }

  registerPanicHotkey();
};

/** Synchronous, for `before-quit`. */
export const stopDevTools = (): void => {
  unregisterPanicHotkey();
  commandServer?.stop();
  commandServer = null;
  stopLogFileSink();
  try {
    setState("devServer", { port: null, armed: false });
  } catch {
    // The view may already be gone at quit.
  }
};
