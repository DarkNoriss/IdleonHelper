import type { Game } from "../../game/game";
import { codex } from "./codex";
import { navigateTo } from "./helpers";

export const quickRef = {
  toStorage: async (game: Game): Promise<boolean> => {
    return await navigateTo(
      "ui/codex/quik-ref/storage/deposit_cash",
      "ui/codex/quik-ref/storage/storage",
      codex.toQuikRef,
      game,
      "Storage"
    );
  },
} as const;
