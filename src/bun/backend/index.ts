// Barrel file for backend module
// Re-exports all backend functionality for cleaner imports

// Backend client exports
export {
  type ConnectionStatus,
  getConnectionStatus,
  getLastError,
  initializeBackend,
  onStatusChange,
} from "./backend-client";

// Backend command exports
export { backendCommand } from "./backend-command";
export type { ClickPreset } from "./backend-config";
// Backend config exports
export {
  backendConfig,
  getClickOptionsFromPreset,
  getDragOptionsFromPreset,
} from "./backend-config";
// Backend process exports
export { startBackend, stopBackend } from "./backend-process";
// Backend types exports
export type {
  ClickRequest,
  ClickResponse,
  DragRepeatRequest,
  DragRepeatResponse,
  DragRequest,
  DragResponse,
  FindRequest,
  FindResponse,
  FindWithDebugRequest,
  FindWithDebugResponse,
  HsvColor,
  Match,
  Point,
  ReadRegionsResponse,
  Rect,
  RegionResult,
  ScreenOffset,
} from "./backend-types";
