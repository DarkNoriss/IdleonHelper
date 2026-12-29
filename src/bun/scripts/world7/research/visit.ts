// How Research leaves the character's map (#420): by the common way to
// the work, with the Research screen opened at its desk in the World 7 town.
// Where the character is, the map helper says (ADR 0118).

import { RESEARCH_WORLD } from "../../../../shared/research/trip";
import { townOf } from "../../../../shared/world-map/maps";
import type { Point } from "../../../game/game";
import { goToTownOf, lookingAgain } from "../../_shared/away/arrive";
import {
  type Away as AwayFromMap,
  type AwayDeps,
  goAway as leaveMap,
  type Journey,
} from "../../_shared/away/go-away";
import type { KeepFrame } from "../../_shared/frame-keeper";
import { GameMenuOpen } from "../../game-nav/world-map";
import { Key } from "../../keys";
import { clearingResearch, findDesk, isResearchOpen } from "./research-screen";

export type VisitDeps = AwayDeps & {
  keepFrame: KeepFrame;
};

export { RESEARCH_WORLD };
export const TOWN = townOf(RESEARCH_WORLD);
const OPEN_TRIES = 3;
const DESK_POLL_MS = 500;
const DESK_POLLS = 10;
/** From map 301, the next one, the character arrives at the town's right end,
 *  with the desk out of view: five steps showed it (seen live, #413). */
const WALK_STEPS = 10;
const WALK_STEP_MS = 1000;
/** The camera goes on after the character stands. */
const WALK_SETTLE_MS = 1500;

/** Walks left until the desk is in view; null when it never is, or once the
 *  Research screen is open: a click on the desk can count late, and no key is
 *  held over the screen (ADR 0112). */
const walkToDesk = async ({
  game,
  log,
  wait,
}: VisitDeps): Promise<Point | null> => {
  log("info", "walk left: the desk is not in view");
  for (let steps = 0; steps < WALK_STEPS; steps++) {
    if (await isResearchOpen(game)) {
      return null;
    }
    await game.key(Key.LEFT, { holdTime: WALK_STEP_MS });
    await wait(WALK_SETTLE_MS);
    const desk = await findDesk(game);
    if (desk !== null) {
      return desk;
    }
  }
  return null;
};

/** In the World 7 town, a click on the desk. */
const openResearch = async (deps: VisitDeps): Promise<void> => {
  const { game, wait, clearScreen } = deps;
  let hasWalked = false;
  let isStillOpen = false;
  for (let tries = 0; tries < OPEN_TRIES; tries++) {
    if (!(await clearScreen())) {
      throw new GameMenuOpen(
        "the Research screen was not opened: the game menu is still open"
      );
    }
    // The desk lies under it, so there is nothing to walk to: no key is held
    // over the open screen (#784).
    isStillOpen = await isResearchOpen(game);
    if (isStillOpen) {
      continue;
    }
    let desk = await findDesk(game);
    for (let polls = 0; desk === null && polls < DESK_POLLS; polls++) {
      await wait(DESK_POLL_MS);
      desk = await findDesk(game);
    }
    if (desk === null && !hasWalked) {
      hasWalked = true;
      desk = await walkToDesk(deps);
    }
    if (desk === null) {
      continue;
    }
    await game.click(desk);
    for (let polls = 0; polls < DESK_POLLS; polls++) {
      await wait(DESK_POLL_MS);
      if (await isResearchOpen(game)) {
        return;
      }
    }
  }
  throw new Error(
    isStillOpen
      ? "the Research screen did not close: its EXIT takes no click"
      : "the Research screen did not open: its desk is not in view, or takes no click"
  );
};

/** The character on its way to the work. */
export type Away = AwayFromMap & {
  /** Opens the Research screen, in the town, where the first call brings the
   *  character. Open already, it opens anew, so that the game counts its
   *  totals again (`CountedTotals`). */
  openResearch: () => Promise<void>;
};

/** The common `goAway`, which can open the Research screen and sees it closed. */
export const goAway = (
  given: VisitDeps,
  journey: Journey,
  work: (away: Away) => Promise<void>
): Promise<void> => {
  const deps = clearingResearch(given);
  return leaveMap(deps, journey, (common) => {
    const away = lookingAgain(common, deps.log);
    let wasOpen = false;
    return work({
      ...away,
      openResearch: async () => {
        if (!wasOpen) {
          await goToTownOf(away, deps.log, TOWN, "the Research desk");
        }
        await openResearch(deps);
        wasOpen = true;
      },
    });
  });
};

/** Does `work` on the open Research screen, and closes it. */
export const visitResearch = (
  deps: VisitDeps,
  journey: Journey,
  /** `reopen` opens the Research screen anew. */
  work: (reopen: () => Promise<void>) => Promise<void>
): Promise<void> =>
  goAway(deps, journey, async ({ openResearch: open }) => {
    await open();
    await work(open);
  });
