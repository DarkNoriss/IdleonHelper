// Barrel file for the backend module: the backend process and its status.
// Scripts reach the game through the Game (src/bun/game), not from here.

export {
  type ConnectionStatus,
  getConnectionStatus,
  getLastError,
  initializeBackend,
  onStatusChange,
} from "./backend-client";
export { startBackend, stopBackend } from "./backend-process";
