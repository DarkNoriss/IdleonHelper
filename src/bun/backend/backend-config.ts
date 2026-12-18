import { gameDefaults } from "../game/game-defaults";

// The old verbs' view of the Game defaults (game/game-defaults.ts holds them).
export const backendConfig = {
  find: {
    timeoutMs: gameDefaults.waitFor.timeoutMs,
    intervalMs: gameDefaults.waitFor.intervalMs,
    threshold: gameDefaults.threshold,
  },
  isVisible: gameDefaults.look,
  click: gameDefaults.click,
  drag: gameDefaults.drag,
} as const;

export {
  type ClickPreset,
  getClickOptionsFromPreset,
  getDragOptionsFromPreset,
} from "../game/game-defaults";
