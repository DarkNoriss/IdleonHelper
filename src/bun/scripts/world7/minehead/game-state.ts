import {
  DEPTH_CHARGE,
  type GameKit,
  type MineheadGame,
  revealTile,
  startGame,
} from "@/shared/minehead/game";
import type { CountersRead, GridRead } from "./game-screen";

/** What the screen does not show. The Script knows it from its own play; for a
 *  game it takes over it has to decide what to assume (ADR 0075). */
export type Unseen = {
  baseDamage: number;
  /** Saves of square 166 left. */
  squareSaves: number;
  /** Tiles still covered that square 166 saved from. */
  knownDepthCharges: number;
  /** While the button is broken; null when not known. */
  buttonUses: number | null;
  /** In this Turn. */
  buttonPresses: number;
  /** Whether a tile was clicked in this Turn. */
  clicked: boolean;
};

/** The game as the rules module and the planner take it, or what of it could
 *  not be read. */
export const gameOnScreen = (
  kit: GameKit,
  { tiles, lives, blocks }: GridRead,
  counters: CountersRead,
  unseen: Unseen
): { game: MineheadGame } | { unread: string[] } => {
  const { goldenTiles, button, additive, blueCrowns, crowns } = counters;
  const hp = counters.hp === "none" ? null : counters.hp;
  const buttonUses = button?.broke ? unseen.buttonUses : (button?.uses ?? null);
  const unread = [
    ...tiles.flatMap((tile, i) => (tile === null ? [`tile ${i + 1}`] : [])),
    ...Object.entries({
      lives,
      Blocks: blocks,
      "Golden Tiles": goldenTiles,
      "button uses": buttonUses,
      "additive bonus": additive,
      "Blue Crowns": blueCrowns,
      crowns,
      HP: hp,
    }).flatMap(([name, value]) => (value === null ? [name] : [])),
  ];

  const game = startGame(kit, (hp?.value ?? 0) / unseen.baseDamage);
  const { turn } = game;
  for (const tile of tiles) {
    if (tile?.state === "covered") {
      turn.golden += tile.golden ? 1 : 0;
    } else if (tile?.tile === DEPTH_CHARGE) {
      turn.hidden--;
      turn.depthCharges--;
      turn.revealed++;
    } else if (tile) {
      // The crowns and the Golden Tiles left are read, not counted
      revealTile(game, tile.tile, { blueCrown: false, golden: false });
    }
  }
  if (turn.depthCharges < 0) {
    unread.push("Depth Charges");
  }
  if (unread.length > 0) {
    return { unread };
  }
  turn.crowns = crowns!;
  turn.knownDepthCharges = unseen.knownDepthCharges;
  turn.buttonPresses = unseen.buttonPresses;
  turn.buttonBroke = button!.broke;
  turn.clicked = unseen.clicked;
  return {
    game: {
      ...game,
      lives: lives!,
      blocks: blocks!,
      goldenTiles: goldenTiles!,
      buttonUses: buttonUses!,
      squareSaves: unseen.squareSaves,
      additive: additive!,
      blueCrowns: blueCrowns!,
    },
  };
};
