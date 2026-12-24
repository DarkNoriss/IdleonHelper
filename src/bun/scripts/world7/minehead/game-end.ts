// How a Minehead game ended, by the Opponent tab (ADR 0075): another Opponent
// after a win, the same one after a loss. The screen closes by itself when a
// game is over, so it is opened once more, and closed again.

import { OPPONENTS } from "@/shared/minehead/tables";
import type { Game, Point } from "../../../game/game";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { reachState } from "../../_shared/reach-state";
import { STATION_LABEL, findTownLabel } from "../../game-nav/world-7-town";
import { isGameStanding } from "./game-screen";
import {
  BUTTON_FROM_LABEL,
  CLOSE_POINT,
  isScreenOpen,
  readTabOpponent,
} from "./opponent-tab";

export type EndDeps = {
  game: Game;
  token: CancellationToken;
  log: (level: "info" | "warn" | "error", msg: string) => void;
  wait: (ms: number) => Promise<void>;
  now: () => number;
};

const CLOSES_MS = 10_000;
const TAB_READS_MS = 3000;
const POLL_MS = 150;
const OPPONENTS_TAB: Point = { x: 233, y: 122 };

const until = async <T>(
  { wait, now }: EndDeps,
  forMs: number,
  ask: () => Promise<T>,
  isDone: (answer: T) => boolean
): Promise<T> => {
  const deadline = now() + forMs;
  for (;;) {
    const isLast = now() >= deadline;
    const answer = await ask();
    if (isDone(answer) || isLast) {
      return answer;
    }
    await wait(POLL_MS);
  }
};

/** Opens the screen from the town; a reason when it does not open. `walks` is
 *  for a character that has just arrived and may hide the way in. */
export const openScreen = async (
  deps: EndDeps,
  { walks }: { walks: boolean } = { walks: false }
): Promise<string | null> => {
  const { game, token, log } = deps;
  const label = await findTownLabel(game, token, log, { walks });
  if (typeof label === "string") {
    return label;
  }
  const { answer } = await reachState(deps, {
    read: async () =>
      (await isScreenOpen(game))
        ? "open"
        : (await game.look(STATION_LABEL)).length > 0
          ? "town"
          : null,
    isThere: (state) => state === "open",
    from: "town",
    click: {
      x: label.x + BUTTON_FROM_LABEL.x,
      y: label.y + BUTTON_FROM_LABEL.y,
    },
    options: { holdTime: 80 },
  });
  return answer === "there"
    ? null
    : "the Minehead screen did not open by a click on its button";
};

const readOpponent = async (deps: EndDeps): Promise<number | null> => {
  const read = () =>
    until(
      deps,
      TAB_READS_MS,
      () => readTabOpponent(deps.game),
      (opponent) => opponent !== null
    );
  const first = await read();
  if (first !== null || !(await isScreenOpen(deps.game))) {
    return first;
  }
  // Another tab may be in front
  await deps.game.click(OPPONENTS_TAB, { holdTime: 80 });
  return read();
};

/** Closes it by its X; a warning when it stays. */
export const closeScreen = async (deps: EndDeps): Promise<void> => {
  const { answer } = await reachState(deps, {
    read: async () => ((await isScreenOpen(deps.game)) ? "open" : "closed"),
    isThere: (state) => state === "closed",
    click: CLOSE_POINT,
    options: { holdTime: 80 },
  });
  if (answer !== "there") {
    deps.log("warn", "the Minehead screen did not close by its X");
  }
};

/**
 * Whether a game that is over was won, by the Opponent tab.
 * @param opponent - The one it was played against, by its index.
 * @returns why it cannot be told, else "won" or "lost".
 */
export const confirmEnd = async (
  deps: EndDeps,
  opponent: number
): Promise<"won" | "lost" | { why: string }> => {
  const stands = await until(
    deps,
    CLOSES_MS,
    () => isGameStanding(deps.game),
    (answer) => answer === false
  );
  if (stands !== false) {
    return { why: "the screen of the game did not close" };
  }
  const why = await openScreen(deps);
  if (why !== null) {
    return { why };
  }
  const next = await readOpponent(deps);
  await closeScreen(deps);
  if (next === null) {
    return { why: "the HP on the Opponent tab does not read" };
  }
  if (next === opponent) {
    return opponent === OPPONENTS.length - 1
      ? { why: "it was the last Opponent, who stays also after a win" }
      : "lost";
  }
  return next === opponent + 1
    ? "won"
    : {
        why: `the Opponent tab shows Opponent ${next + 1}, and the game was against Opponent ${opponent + 1}`,
      };
};
