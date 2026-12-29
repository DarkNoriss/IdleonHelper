// How a Script that works on a screen of a town gets the character there
// (ADR 0111, 0118): by the travel helper, with one more look before a TELEPORT
// that showed nothing counts for one that did nothing.

import type { OnMap } from "../../game-nav/teleport";
import type { Arrival } from "../../game-nav/travel";
import { type AwayLog, mapName } from "./away";
import type { Away } from "./go-away";

/** Each answer of the map helper, for the log and for why a Run ends. */
export const ARRIVAL_TEXT: Record<Arrival, string> = {
  here: "it stood there already",
  arrived: "teleported, and the world map names it",
  forbidden: "the character must not teleport, and is not there",
  closed: "it cannot be selected on the world map",
  unread: "the world map does not read, so no TELEPORT was sent",
  stayed:
    "TELEPORT did nothing: no teleport left, or the game is not answering",
  elsewhere: "TELEPORT was sent, but the world map has the character elsewhere",
  unconfirmed:
    "TELEPORT was sent, but the world map does not tell where it ended",
};

/** `away`, but a slow TELEPORT looks like one that did nothing, so its map is
 *  looked for once more before a Run goes by that. */
export const lookingAgain = (away: Away, log: AwayLog): Away => {
  const lookAgain = async (map: number): Promise<OnMap> => {
    log(
      "info",
      `TELEPORT showed nothing: look whether the character is on ${mapName(map)}`
    );
    const seen = await away.lookOn(map);
    if (seen === "here") {
      await away.autoIsOff();
    }
    return seen;
  };
  return {
    ...away,
    go: async (map) => {
      const failed = await away.go(map);
      if (failed !== "stayed") {
        return failed;
      }
      const seen = await lookAgain(map);
      return seen === "here" ? null : seen === "unread" ? seen : "stayed";
    },
    travelTo: async (map) => {
      let went = await away.travelTo(map);
      if (went === "stayed") {
        const seen = await lookAgain(map);
        went =
          seen === "here"
            ? "arrived"
            : seen === "unread"
              ? "unconfirmed"
              : "stayed";
      }
      log(
        went === "here" || went === "arrived" ? "info" : "warn",
        `go to ${mapName(map)}: ${ARRIVAL_TEXT[went]}`
      );
      return went;
    },
  };
};

/** Brings the character to the town that `screen` opens in. What the world map
 *  proves ends the Run. What it does not tell is no reason to: the screen
 *  opens only in its town (ADR 0113). */
export const goToTownOf = async (
  { travelTo, autoIsOff }: Pick<Away, "travelTo" | "autoIsOff">,
  log: AwayLog,
  town: number,
  /** What is looked for there, as "the Research desk". */
  screen: string
): Promise<void> => {
  const went = await travelTo(town);
  if (went === "here" || went === "arrived") {
    return;
  }
  if (went !== "unread" && went !== "unconfirmed") {
    throw new Error(
      `the character is not in ${mapName(town)}: ${ARRIVAL_TEXT[went]}`
    );
  }
  log("warn", `look for ${screen} all the same: only the town has it`);
  await autoIsOff();
};
