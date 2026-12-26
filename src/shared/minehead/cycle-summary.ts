// One Minehead Cycle as it is kept (#572): what it did, and what the gain is
// worked out from later (#573, #548). No character name is in it.
import type { MineheadBuy } from "@/types/scripts";
import type { RunSummary } from "../sessions";
import type { PlayedGame, PlayedTurn } from "./played-game";

export type MineheadCycleEnd =
  | "done"
  /** It started no new game, for the other Scripts' sake. */
  | "timeUp"
  /** A job failed, or the way home did. */
  | "failed"
  /** It broke off in a Minehead game, which stands. */
  | "stands"
  | "frozen"
  | "stopped";

/** Minehead at one end of a Minehead Cycle. What is not known is null. */
export type MineheadThen = {
  /** The next Opponent by its index from 0; as many are beaten. */
  opponent: number | null;
  triesLeft: number | null;
  mineCurrency: number | null;
  currencyPerHour: number | null;
  /** As the game showed it, worked out for these levels. */
  baseDamage: number | null;
  /** The HP beaten with a chance of 30%, against the Depth Charges of the
   *  next Opponent of then. */
  strength: number | null;
  /** Of every Minehead upgrade, by its index. */
  levels: readonly (number | null)[];
  /** Of the character in play: it opens the Minehead upgrades. */
  researchLevel: number | null;
  /** AUTO as read before the trip, or as left after it. null when there was no
   *  trip or it did not get there; not in the summaries from before #749. */
  auto?: "on" | "off" | null;
};

export type MineheadCycleSummary = RunSummary & {
  before: MineheadThen;
  after: MineheadThen;
  /** One level each, in order. */
  bought: MineheadBuy[];
  games: PlayedGame[];
  ended: MineheadCycleEnd;
  /** The next daily reset after its end, about, by our clock: it takes the
   *  tries that are left. null when the Save did not say. */
  reset: number | null;
  /** What went wrong; null when nothing did. */
  why: string | null;
};

/** What the page's list shows of a Turn. */
export type MineheadTurnLine = Pick<
  PlayedTurn,
  "end" | "hit" | "hp" | "lives"
> & {
  attackAfter: number;
  /** Tiles that were opened, Depth Charges left out. */
  tiles: number;
};

export type MineheadGameLine = Pick<
  PlayedGame,
  "start" | "opponent" | "chance" | "result" | "confirmed" | "takenOver" | "hp"
> & { turns: MineheadTurnLine[] };

/** What the page's list shows of a Minehead Cycle. */
export type MineheadCycleLine = Omit<MineheadCycleSummary, "games"> & {
  /** Its Minehead session. */
  sessionId: string;
  games: MineheadGameLine[];
};

const turnLine = ({
  rule,
  moves,
  end,
  hit,
  hp,
  lives,
}: PlayedTurn): MineheadTurnLine => ({
  attackAfter: rule.attackAfter,
  tiles: moves.filter(({ move }) => move === "tile").length,
  end,
  hit,
  hp,
  lives,
});

export const mineheadCycleLine = (
  sessionId: string,
  { games, ...cycle }: MineheadCycleSummary
): MineheadCycleLine => ({
  ...cycle,
  sessionId,
  games: games.map(
    ({ start, opponent, chance, result, confirmed, takenOver, hp, turns }) => ({
      start,
      opponent,
      chance,
      result,
      confirmed,
      takenOver,
      hp,
      turns: turns.map(turnLine),
    })
  ),
});

/** How many the page lists. */
export const MINEHEAD_CYCLES_SHOWN = 30;
