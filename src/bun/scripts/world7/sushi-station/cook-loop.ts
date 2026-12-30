// The Cook Script's work (ADR 0119): cook, sort, Merge, round after round,
// until the player stops it or a round finds nothing to Cook and nothing to
// Merge. A round whose presses the game lost is played again. Then the Board is organized, so the station earns the most while
// nobody works it. A stop sends no more input (ADR 0111), and an exit cleanup
// can only click, so a stopped Run leaves the Board as it is.

import type { CycleSummary } from "@/shared/sushi/cycle-summary";
import { NO_COOK_TEXT } from "@/shared/sushi/hold";
import { plural } from "@/shared/sushi/words";
import { isCancellation } from "../../../game/protocol";
import { type CookRun, pairsText, runCookRound } from "./cook";
import { runOrganize } from "./organize";

/** What a Cook Run did, all its rounds together. */
export type CookResult = { rounds: number; cooks: number; merges: number };

/** Rounds in a row in which the game took no press of the Cook button and
 *  there was nothing to Merge, before the loop ends: a `guess`. A round presses
 *  up to 3 times, so it is over the 7 drags in a row seen lost
 *  (docs/game-input.md). */
export const LOST_PRESS_ROUNDS_LIMIT = 5;

/** Why nothing is left to do, after what the Run did, in a player's words. */
const endText = (round: CycleSummary, done: string): string => {
  const kept = round.pairsKept ?? 0;
  if (kept > 0) {
    return `nothing more to Cook — ${done}; ${pairsText(kept)} kept${
      round.isCookUnpaid === true
        ? `, as ${NO_COOK_TEXT}: set a lower one`
        : " for a Burst on a fuller Board"
    }`;
  }
  return `nothing more to Cook or Merge — ${done}${
    round.isStaircase === true
      ? `; the Board is one full staircase with no pair to Merge, so no Slot can be freed for a Cook${round.isSlotToBuy === true ? ": buy a Slot to go on" : ""}`
      : ""
  }`;
};

/** Cooks, sorts and Merges for as long as there is something to do, in the
 *  World 7 town, then organizes the Board. */
export const runCook = async (run: CookRun): Promise<CookResult> => {
  const log: CookRun["log"] = (level, msg) =>
    run.log(level, `sushi-cook: ${msg}`);
  let rounds = 0;
  const tally = { cooks: 0, merges: 0 };
  let isOrganizing = false;
  /** Rounds in a row that only lost their presses, and those presses. */
  const lost = { rounds: 0, presses: 0 };
  const made = (): string =>
    `${plural(tally.cooks, "Cook")}, ${plural(tally.merges, "Merge")}`;
  try {
    for (;;) {
      run.token.throwIfCancelled();
      const round = await runCookRound({ ...run, tally });
      rounds++;
      if (round.cooks > 0 || round.merges > 0) {
        lost.rounds = 0;
        lost.presses = 0;
        continue;
      }
      const done = `${plural(rounds, "round")}, ${made()}`;
      const presses = round.pressesLost ?? 0;
      if (presses === 0) {
        // A round that did neither changes nothing for the next one.
        log("info", endText(round, done));
        break;
      }
      // Its presses were lost, so there is still a Cook to make: again.
      lost.rounds++;
      lost.presses += presses;
      if (lost.rounds >= LOST_PRESS_ROUNDS_LIMIT) {
        const kept = round.pairsKept ?? 0;
        log(
          "warn",
          `stop — the game took none of the last ${plural(lost.presses, "press", "presses")} of the Cook button, ${plural(lost.rounds, "round")} in a row, though Slots are empty and the fuel counted pays for a Cook — ${done}${kept > 0 ? `; ${pairsText(kept)} kept` : ""}`
        );
        break;
      }
    }
    isOrganizing = true;
    await runOrganize(run);
  } catch (error) {
    if (isCancellation(error)) {
      log(
        "info",
        isOrganizing
          ? `stopped while the Board was organized, after ${plural(rounds, "round")}, ${made()} — it may be organized in part, as a stop sends no more input: Organize does the rest`
          : `stopped in round ${rounds + 1}, after ${made()} — the Board is not organized, as a stop sends no more input: Organize does it`
      );
    }
    throw error;
  }
  return { rounds, ...tally };
};
