import type { Game } from "../../game/game";
import {
  ALCHEMY_BREWING_BG,
  ALCHEMY_BREWING_OFF,
  ALCHEMY_EXIT,
  ALCHEMY_TAB,
} from "../world2/alchemy-upgrade/alchemy-upgrade-constants";
import { codex } from "./codex";
import { navigateTo } from "./helpers";

const toAlchemy = async (game: Game): Promise<boolean> =>
  navigateTo(ALCHEMY_EXIT, ALCHEMY_TAB, codex.toQuikRef, game, "Alchemy");

const toBrewing = async (game: Game): Promise<boolean> =>
  navigateTo(
    ALCHEMY_BREWING_BG,
    ALCHEMY_BREWING_OFF,
    toAlchemy,
    game,
    "Brewing"
  );

export const alchemy = { toAlchemy, toBrewing } as const;
