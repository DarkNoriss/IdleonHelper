// The `buy` mode (#413): spends Research Points on the Grid squares of the
// list the page showed when its button was pressed, one level at a time and
// nothing else. The list is the plan's, whose order is one table
// (`src/shared/research/buy-order.ts`); this file orders and adds nothing.
//
// A point cannot be taken back, so UPGRADE is clicked only right after the
// screen said that the listed square is selected, one level below the listed
// one, with a point left. After it the level must be one up and the points
// must have fallen as the rules say, or the Run buys no more. The game can
// lose a click (#292): UPGRADE is clicked again only after both reads said
// that nothing was bought.

import { pointsToSpend } from "../../../../shared/research/buy-plan";
import { wasLensPlaced } from "../../../../shared/research/due";
import { owned, type ResearchAccount } from "../../../../shared/research/rules";
import { SQUARES, squareAt } from "../../../../shared/research/tables";
import { openWorlds } from "../../../../shared/research/trip";
import type { ResearchBuy } from "../../../../types/scripts";
import type { RunSave } from "../../../save/run-save";
import { FrozenFrames } from "../../_shared/back-off";
import {
  nameOnScreen,
  readSquare,
  type SelectedSquare,
  squarePoint,
  UPGRADE,
} from "./grid-screen";
import { ScreenDisagrees } from "./research-check";
import { type Memories, type ResearchNow, researchNow } from "./research-now";
import { isResearchOpen, readLevel, readPoints } from "./research-screen";
import { RESEARCH_WORLD, type VisitDeps, visitResearch } from "./visit";

export type BuyWorkDeps = VisitDeps & { memories: Memories };

export type BuysDeps = BuyWorkDeps & { save: RunSave };

const POLL_MS = 150;
/** How long the screen may take to show what a click did. */
const SHOWS_MS = 3000;
/** A click that selects a square, or lets go of it, is harmless to repeat. */
const SELECT_CLICKS = 3;
/** With a read between them that says the first did nothing. */
const UPGRADE_CLICKS = 2;

const stepText = ({ square, level }: ResearchBuy): string =>
  `${squareAt(square)} ${SQUARES.get(square)?.name ?? ""} to ${level}`;

const pointsText = (points: number): string =>
  `${points} Research Point${points === 1 ? "" : "s"}`;

/** Why a list is none the plan could have made; null when it may be one. Each
 *  level of a square follows the one before it. */
const listProblem = (list: readonly ResearchBuy[]): string | null => {
  const levels = new Map<number, number>();
  for (const { square, level } of list) {
    const info = SQUARES.get(square);
    if (info === undefined) {
      return `square ${square} is none this app knows`;
    }
    const before = levels.get(square);
    if (
      !Number.isInteger(level) ||
      level < 1 ||
      level > info.maxLevel ||
      (before !== undefined && level !== before + 1)
    ) {
      return `level ${level} of ${squareAt(square)} does not follow`;
    }
    levels.set(square, level);
  }
  return null;
};

/** What the screen shows with no square selected. */
type Count = { points: number; researchLevel: number };

/** What buying needs on the open Research screen. `bought` says what it did,
 *  also after a failure. */
export const createBuyWork = (
  deps: BuyWorkDeps,
  research: ResearchNow,
  /** Opens the Research screen, whatever is open. */
  open: () => Promise<void>
) => {
  const { game, log, wait, now } = deps;
  const { character } = research;
  const memory = deps.memories.buys;

  /** As it is known, with what the screen has shown since. */
  let account: ResearchAccount = research.account();
  const withSquare = (square: number, level: number): ResearchAccount => ({
    ...account,
    squares: account.squares.map((one, i) =>
      i === square ? { ...one, level } : one
    ),
  });
  const isAt = (step: ResearchBuy): void => {
    account = withSquare(step.square, step.level);
    memory.bought(character, step, now());
  };

  // ── Reading and clicking the squares ───────────────────────────────────────

  /** Reads until there is an answer or the time is over. */
  const until = async <T>(read: () => Promise<T | null>): Promise<T | null> => {
    const end = now() + SHOWS_MS;
    for (;;) {
      const answer = await read();
      if (answer !== null || now() >= end) {
        return answer;
      }
      await wait(POLL_MS);
    }
  };

  /** Clicks a square until `read` has an answer: null when it never has. */
  const clickSquare = async <T>(
    square: number,
    read: (selected: SelectedSquare | null) => Promise<T | null>
  ): Promise<T | null> => {
    const frames = new Set<string | undefined>();
    for (let clicks = 0; clicks < SELECT_CLICKS; clicks++) {
      await game.click(squarePoint(square));
      const answer = await until(async () => {
        const { selected, frame } = await readSquare(game);
        frames.add(frame);
        return read(selected);
      });
      if (answer !== null) {
        return answer;
      }
    }
    if (frames.size === 1 && !frames.has(undefined)) {
      throw new FrozenFrames(
        `the Frame stays byte-identical after ${SELECT_CLICKS} clicks on ${squareAt(square)}`
      );
    }
    return null;
  };

  /** The panel's square when it is the one asked for, by its name. */
  const ifIt = (
    square: number,
    selected: SelectedSquare | null
  ): SelectedSquare | null =>
    selected?.name === nameOnScreen(square) ? selected : null;

  /** Selects a square; its panel must say so. */
  const select = async (square: number): Promise<SelectedSquare> => {
    let last = (await readSquare(game)).selected;
    const selected =
      ifIt(square, last) ??
      (await clickSquare(square, async (seen) => {
        last = seen ?? last;
        return ifIt(square, seen);
      }));
    if (selected === null) {
      throw new Error(
        `${squareAt(square)} could not be selected: the panel should say ${SQUARES.get(square)!.name}, and reads ${last === null ? "nothing" : last.name}`
      );
    }
    const { maxLevel } = SQUARES.get(square)!;
    if (selected.maxLevel !== maxLevel) {
      throw new Error(
        `${squareAt(square)} goes to level ${selected.maxLevel} in the game and to ${maxLevel} in this app: the game has changed`
      );
    }
    return selected;
  };

  const readCount = async (): Promise<Count | null> => {
    const researchLevel = await readLevel(game);
    const points = await readPoints(game);
    return points !== null &&
      researchLevel !== null &&
      researchLevel === (await readLevel(game))
      ? { points, researchLevel }
      : null;
  };

  /** Lets go of a square; the points show only then, so a read of them is
   *  from after every click before it. */
  const letGo = async (square: number): Promise<Count> => {
    const count = await clickSquare(square, (selected) =>
      selected === null ? readCount() : Promise.resolve(null)
    );
    if (count === null) {
      throw new Error(
        "the Research Points left do not read on the Research screen"
      );
    }
    return count;
  };

  /** The points the rules give, at the Research level on screen. */
  const pointsOf = (of: ResearchAccount, researchLevel: number): number =>
    owned({ ...of, level: researchLevel }).value.pointsLeft;

  // ── The buys ─────────────────────────────────────────────────────────────

  const bought: ResearchBuy[] = [];
  /** A buy whose UPGRADE is on its way, or did what is not known yet. */
  let unsettled: ResearchBuy | null = null;

  /** Makes sure that no point was spent since the last Save. Bonuses that
   *  count as 0 only hide points, so the Save's number is the least there is. */
  const checkPoints = ({ points, researchLevel }: Count): void => {
    const least = pointsOf(account, researchLevel);
    if (points < least) {
      throw new ScreenDisagrees(
        `the screen has ${pointsText(points)} left and the last Save ${least}: some were spent since`
      );
    }
    if (owned(account).missing.length > 0) {
      log(
        "info",
        `${pointsText(points)} left on screen; how many the Save has is not known`
      );
    } else if (points > least) {
      log(
        "info",
        `${pointsText(points)} left on screen, ${points - least} more than in the last Save: only the list is bought`
      );
    }
  };

  /** Clicks UPGRADE with the square selected; the level the panel then has. */
  const upgrade = async ({ square, level }: ResearchBuy): Promise<number> => {
    await game.click(UPGRADE);
    const risen = await until(async () => {
      const { selected } = await readSquare(game);
      return ifIt(square, selected)?.level === level ? level : null;
    });
    if (risen !== null) {
      return risen;
    }
    // The game closes the screen after a buy that gives a Lens (72 and 91).
    if (!(await isResearchOpen(game))) {
      await open();
    }
    return (await select(square)).level;
  };

  /** Buys one level; the count after it. */
  const buy = async (step: ResearchBuy, first: Count): Promise<Count> => {
    const { square, level } = step;
    const after = withSquare(square, level);
    let before = first;
    for (let clicks = 1; ; clicks++) {
      unsettled = step;
      memory.lostSight(character, now());
      const shown = await upgrade(step);
      const count = await letGo(square);
      const pointsWith = (of: ResearchAccount): number =>
        before.points +
        pointsOf(of, count.researchLevel) -
        pointsOf(account, before.researchLevel);
      const said = `${squareAt(square)} reads level ${shown}, and ${pointsText(before.points)} became ${count.points}`;
      const isBought = shown === level;
      const expected = pointsWith(isBought ? after : account);
      if (isBought) {
        bought.push(step);
        memory.bought(character, step, now());
      }
      if (isBought || (shown === level - 1 && count.points === expected)) {
        unsettled = null;
      }
      if (unsettled !== null || count.points !== expected) {
        throw new ScreenDisagrees(
          `buying stops: after UPGRADE on ${stepText(step)}, ${said} where ${pointsWith(after)} were expected`
        );
      }
      memory.sawAll(character);
      if (isBought) {
        account = after;
        memory.sawPoints(
          character,
          { ...account, level: count.researchLevel },
          count.points
        );
        log(
          "info",
          `bought ${stepText(step)}: ${pointsText(count.points)} left`
        );
        return count;
      }
      if (clicks === UPGRADE_CLICKS) {
        throw new ScreenDisagrees(
          `buying stops: the game took none of ${UPGRADE_CLICKS} clicks on UPGRADE for ${stepText(step)}`
        );
      }
      log("warn", `the click on UPGRADE did nothing (${said}): once more`);
      before = count;
      const again = await select(square);
      if (again.level !== level - 1) {
        throw new ScreenDisagrees(
          `buying stops: ${squareAt(square)} now reads level ${again.level}, and no point was spent`
        );
      }
    }
  };

  const buyList = async (list: readonly ResearchBuy[]): Promise<void> => {
    let count = await until(readCount);
    if (count === null) {
      throw new Error(
        "the Research Points left do not read on the Research screen"
      );
    }
    let isChecked = false;
    for (const step of list) {
      const { square, level } = step;
      const seen = await select(square);
      if (seen.level >= level) {
        isAt({ square, level: seen.level });
        log("info", `${stepText(step)} is bought already`);
        count = await letGo(square);
        continue;
      }
      if (seen.level !== level - 1) {
        throw new ScreenDisagrees(
          `${squareAt(square)} is at level ${seen.level}, so level ${level} is not its next: the list is old`
        );
      }
      if (count.points < 1) {
        log("info", `no Research Point is left for ${stepText(step)}`);
        return;
      }
      if (!isChecked) {
        checkPoints(count);
        isChecked = true;
      }
      count = await buy(step, count);
    }
  };

  return {
    bought: (): readonly ResearchBuy[] => bought,
    /** Buys the list in its order. */
    buy: async (list: readonly ResearchBuy[]): Promise<void> => {
      try {
        await buyList(list);
      } finally {
        if (unsettled !== null) {
          log(
            "warn",
            `whether ${stepText(unsettled)} was bought is not known: UPGRADE may have been clicked, and the screen did not say`
          );
        }
        log(
          "info",
          `bought ${bought.length} of the ${list.length} levels on the list${bought.length === 0 ? "" : `: ${bought.map(stepText).join(", ")}`}`
        );
      }
    },
  };
};

export const runBuys = async (
  deps: BuysDeps,
  list: readonly ResearchBuy[]
): Promise<void> => {
  const { log, memories } = deps;

  const problem = Array.isArray(list) ? listProblem(list) : "it is no list";
  if (problem !== null) {
    throw new Error(`nothing bought: the list is not valid, ${problem}`);
  }
  const research = researchNow(deps);
  if (typeof research === "string") {
    log("warn", `nothing bought: ${research}`);
    return;
  }

  const nothingToDo = (): string | null => {
    const account = research.account();
    if (list.length === 0) {
      return "the list is empty";
    }
    if (!wasLensPlaced(account)) {
      return "no Lens lies on an Observation yet, and the game sells no Grid square before the first one does";
    }
    if (
      list.every(
        ({ square, level }) => (account.squares[square]?.level ?? 0) >= level
      )
    ) {
      return "every level on the list is bought already, by the last Save";
    }
    if (openWorlds(research.saved().whereabouts) < RESEARCH_WORLD) {
      return "World 7 is not open to the active character";
    }
    return pointsToSpend(account, memories.buys.hidden(research.character)) ===
      0
      ? "no Research Point is left, by the last Save"
      : null;
  };
  const reason = nothingToDo();
  if (reason !== null) {
    log("info", `nothing bought: ${reason}`);
    return;
  }

  const stays = await visitResearch(
    deps,
    {
      character: research.character,
      whereabouts: () => research.saved().whereabouts,
      newerSave: (timeoutMs) => research.newer(0, timeoutMs),
    },
    (reopen) => createBuyWork(deps, research, reopen).buy(list)
  );
  if (stays !== null) {
    log("warn", `nothing bought: ${stays}`);
  }
};
