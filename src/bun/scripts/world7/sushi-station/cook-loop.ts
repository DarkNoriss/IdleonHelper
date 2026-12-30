// The Cook Script's work (ADR 0119): cook, sort, Merge, round after round,
// until the player stops it or a round finds nothing to Cook and nothing to
// Merge. Then the Board is organized, so the station earns the most while
// nobody works it. A stop sends no more input (ADR 0111), and an exit cleanup
// can only click, so a stopped Run leaves the Board as it is.

import { plural } from "@/shared/sushi/words";
import { isCancellation } from "../../../game/protocol";
import { type CookRun, pairsText, runCookRound } from "./cook";
import { runOrganize } from "./organize";

/** What a Cook Run did, all its rounds together. */
export type CookResult = { rounds: number; cooks: number; merges: number };

/** Cooks, sorts and Merges for as long as there is something to do, in the
 *  World 7 town, then organizes the Board. */
export const runCook = async (run: CookRun): Promise<CookResult> => {
  const log: CookRun["log"] = (level, msg) =>
    run.log(level, `sushi-cook: ${msg}`);
  let rounds = 0;
  const tally = { cooks: 0, merges: 0 };
  let isOrganizing = false;
  let pairsKept = 0;
  const made = (): string =>
    `${plural(tally.cooks, "Cook")}, ${plural(tally.merges, "Merge")}`;
  try {
    for (;;) {
      run.token.throwIfCancelled();
      const round = await runCookRound({ ...run, tally });
      rounds++;
      // A round that did neither changes nothing for the next one.
      if (round.cooks === 0 && round.merges === 0) {
        pairsKept = round.pairsKept ?? 0;
        break;
      }
    }
    log(
      "info",
      pairsKept > 0
        ? `nothing more to Cook — ${plural(rounds, "round")}, ${made()}; ${pairsText(pairsKept)} kept, as there is no fodder for Heat of the East Wind to lift`
        : `nothing more to Cook or Merge — ${plural(rounds, "round")}, ${made()}`
    );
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
