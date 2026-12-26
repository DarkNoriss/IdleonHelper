// The way home with no Cycle (#753, ADR 0117): brings back a character that a
// stopped Run left off its map, by the kept record, and plays nothing.

import { NO_TRIP_TEXT } from "@/shared/research/trip";
import { isCancellation } from "../../../game/protocol";
import { mapName } from "../../_shared/away/away";
import { endsHere, goAway } from "../../_shared/away/go-away";
import { beforeTrip, journeyOf } from "../../_shared/away/journey";
import { keepAuto } from "../../game-nav/auto";
import { type CycleTripDeps, WAY_HOME_TEXT } from "./trip";

export type BringHomeDeps = CycleTripDeps & {
  /** Whether a Run that was cut off kept its way home. */
  keepsWayHome: () => boolean;
};

/** Throws why the character is not home; the record is kept then. */
export const bringLeftHome = async (deps: BringHomeDeps): Promise<void> => {
  const { left, log } = deps;
  if (left.get() === null && !deps.keepsWayHome()) {
    log("info", "nothing to bring home: no character was left off its map");
    return;
  }
  const back = await beforeTrip(deps);
  if (back === null) {
    throw new Error("no Save came since the game is back");
  }
  const stranded = left.get();
  if (stranded === null) {
    // The way home of the Run that was cut off was all there was.
    return;
  }
  const journey = journeyOf(deps, back, () => null);
  if (typeof journey === "string") {
    throw new Error(journey);
  }
  if (journey.character !== stranded.character) {
    throw new Error(
      `another character is in play than the one that was left on ${stranded.on.map(mapName).join(" or ")}: go on with that one, and press "home" again`
    );
  }
  const away = deps.awayFor(journey.character);
  if (away !== null) {
    throw new Error(away);
  }
  const on = [...new Set([...stranded.on, stranded.home])];
  let isHome = false;
  let hasMoved = false;
  const why = await goAway(
    { ...deps, ...back },
    {
      ...journey,
      stranded: { ...stranded, on },
      changed: (map) => {
        if (!on.includes(map)) {
          hasMoved = true;
          return `the character is on ${mapName(map)} now, neither where it was left nor on ${mapName(stranded.home)}: it stays there, and AUTO as it is. It was ${stranded.auto} before the trip`;
        }
        if (map === stranded.home) {
          isHome = true;
          return `the character is on its own map, ${mapName(map)}, already: only AUTO is set, to ${stranded.auto}`;
        }
        const { carriesTeleportBane, isInForm } = journey.whereabouts();
        if (!(carriesTeleportBane || isInForm)) {
          return null;
        }
        return NO_TRIP_TEXT[carriesTeleportBane ? "teleport-bane" : "in-form"];
      },
      left: () => WAY_HOME_TEXT,
    },
    async () => {}
  );
  if (isHome) {
    // A Game restart puts it there and leaves AUTO off. No teleport, so what
    // forbids one does not count.
    log("info", why ?? "");
    try {
      await keepAuto(deps, stranded.auto);
    } catch (error) {
      // As goAway says it of a stop on the way.
      if (endsHere(error) || isCancellation(error)) {
        log(
          "warn",
          `stopped with the character on ${mapName(stranded.home)}: that is its own map, and AUTO was ${stranded.auto}. ${WAY_HOME_TEXT}`
        );
      }
      throw error;
    }
    left.set(null);
  } else if (hasMoved) {
    left.set(null);
    log("warn", why ?? "");
  } else if (why !== null) {
    throw new Error(why);
  }
};
