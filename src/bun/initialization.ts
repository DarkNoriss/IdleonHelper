import { errorMessage } from "../shared/error-message";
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
    logger.error(`Transcript pruning failed: ${errorMessage(error)}`);
  });

  onStatusChange((status, error) =>
    setState("backendStatus", {
      status: status,
      error,
    })
  );

  initializeBackend()
    .then(() => {
      logger.log("Application initialization completed successfully");
    })
    .catch((error) => {
      logger.error(`Application initialization failed: ${errorMessage(error)}`);
    });

  setTimeout(() => {
    weeklyBattleFetch().catch((error) => {
      logger.error(
        `Failed to fetch weekly battle data on launch: ${errorMessage(error)}`
      );
    });
  });
};

/** Re-sends the backend status once the view has loaded. */
export const pushBackendStatus = (): void => {
  setState("backendStatus", {
    status: getConnectionStatus(),
    error: getLastError(),
  });
};
