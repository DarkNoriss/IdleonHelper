import type { ConnectionStatus } from "../types/scripts";
import {
  getConnectionStatus,
  getLastError,
  initializeBackend,
  onStatusChange,
} from "./backend/index";
import { weeklyBattleFetch } from "./scripts/index";
import { setState } from "./state-hub";
import { initTranscriptSink, logger, pruneOldTranscripts } from "./utils/index";

export const initializeApp = (): void => {
  logger.log("Initializing application...");
  initTranscriptSink();
  pruneOldTranscripts().catch((error) => {
    logger.error(
      `Transcript pruning failed: ${error instanceof Error ? error.message : String(error)}`
    );
  });

  onStatusChange((status, error) =>
    setState("backendStatus", {
      status: status as ConnectionStatus,
      error,
    })
  );

  initializeBackend()
    .then(() => {
      logger.log("Application initialization completed successfully");
    })
    .catch((error) => {
      logger.error(
        `Application initialization failed: ${error instanceof Error ? error.message : String(error)}`
      );
    });

  setTimeout(() => {
    weeklyBattleFetch().catch((error) => {
      logger.error(
        `Failed to fetch weekly battle data on launch: ${error instanceof Error ? error.message : String(error)}`
      );
    });
  });

  // The dev-only tooling (command server, log file sink, panic hotkey) is
  // not wired up on Electrobun yet; ticket #187 ports it.
};

/** Re-sends the backend status once the view has loaded. */
export const pushBackendStatus = (): void => {
  setState("backendStatus", {
    status: getConnectionStatus() as ConnectionStatus,
    error: getLastError(),
  });
};
