import { clickButton, clickTile, dealGrid, type Random } from "../deal";
import {
  attack,
  type GameKit,
  type MineheadGame,
  newTurn,
  startGame,
} from "../game";
import { nextMove, type PlayRule } from "../simulator";

/** Plays a game on dealt grids, one click after the other, as a Script does.
 *  It shares no dealing with the simulator that a planner uses.
 *  @param ruleFor - Asked at the start of each Turn. */
export const playOnGrids = (
  kit: GameKit,
  hp: number,
  ruleFor: (game: MineheadGame) => PlayRule,
  random: Random
): { won: boolean; hp: number; turns: number } => {
  const game = startGame(kit, hp);
  let turns = 0;
  while (game.hp > 0 && game.lives > 0) {
    turns++;
    const grid = dealGrid(kit, game.goldenTiles, random);
    game.turn = newTurn(kit, grid.filter(({ golden }) => golden).length);
    const rule = ruleFor(game);
    for (;;) {
      const move = nextMove(kit, game, rule);
      if (move === "attack") {
        attack(kit, game);
        break;
      }
      if (move === "button") {
        clickButton(game, grid, random);
        continue;
      }
      const places = grid.flatMap(({ revealed, saved, golden }, i) =>
        !revealed && !saved && golden === (move === "golden") ? [i] : []
      );
      const at = places[Math.floor(random() * places.length)]!;
      if (clickTile(kit, game, grid, at, random) === "life") {
        break;
      }
    }
  }
  return { won: game.hp <= 0, hp: game.hp, turns };
};
