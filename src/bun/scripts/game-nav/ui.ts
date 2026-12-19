import type { Game } from "../../game/game";
import { navigateTo } from "./helpers";

export const ui = {
  toCodex: async (game: Game): Promise<boolean> => {
    return await navigateTo(
      "ui/codex/guild",
      "ui/codex",
      undefined,
      game,
      "Codex"
    );
  },
  toItems: async (game: Game): Promise<boolean> => {
    return await navigateTo(
      "ui/items/lock",
      "ui/items",
      undefined,
      game,
      "Items"
    );
  },
  toMap: async (game: Game): Promise<boolean> => {
    return await navigateTo("ui/map/world_1", "ui/map", undefined, game, "Map");
  },
} as const;
