// What each Auto that leaves the character's map does before `goAway`: it first
// ends what a Run that was cut off left to do, and then says where the
// character is by the Save (#723, #740).

import type { Whereabouts } from "../../../../types/whereabouts";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import type { Journey } from "./go-away";
import type { LeftCharacter } from "./left-character";
import type { BackFromBefore } from "./way-home";

export type JourneyDeps = {
  save: RunSave;
  /** The character in play and where it is by a Save, or why the Save does
   *  not say. */
  savedOf: (
    snapshot: SaveSnapshot
  ) => { character: number; whereabouts: Whereabouts } | string;
  /** The character that a stopped Run left off its map. */
  left: LeftCharacter;
};

/** Another Auto has the character off its map: nothing was sent, and nothing
 *  went wrong. */
export class CharacterIsAway extends Error {
  constructor(why: string) {
    super(why);
    this.name = "CharacterIsAway";
  }
}

/** Whether an earlier Run left this character off its map: then it is brought
 *  back also with nothing to play. */
export const isLeft = (
  { left }: Pick<JourneyDeps, "left">,
  character: number
): boolean => left.get()?.character === character;

/** The way there and back, by the newest Save; or why it is not known. */
export const journeyOf = (
  deps: JourneyDeps,
  { broughtTo }: BackFromBefore,
  /** Why there is nothing to do by the newest Save, if so. */
  changed: () => string | null
): Journey | string => {
  const { save, savedOf } = deps;
  const saved = () => {
    const latest = save.latest();
    return latest === null
      ? "there is no Save yet, sign in to sync one"
      : savedOf(latest);
  };
  const first = saved();
  if (typeof first === "string") {
    return first;
  }
  const { character } = first;
  let last = first.whereabouts;
  return {
    character,
    whereabouts: () => {
      const newest = saved();
      if (typeof newest !== "string") {
        if (newest.character !== character) {
          throw new Error("another character is active now");
        }
        last = newest.whereabouts;
      }
      // No Save may show yet where this Run brought it
      return broughtTo === undefined
        ? last
        : { ...last, currentMap: broughtTo };
    },
    newerSave: async (timeoutMs) =>
      (await save.waitForNewer(save.latest()?.receivedAt ?? 0, {
        timeoutMs,
      })) !== null,
    changed: isLeft(deps, character) ? undefined : changed,
    stranded: deps.left.get(),
    onStranded: deps.left.set,
  };
};

export type BeforeTripDeps = {
  /** What a Run does first after one that was cut off; null when it ends
   *  there. */
  beforeMode: () => Promise<BackFromBefore | null>;
  /** The next Run brings the character home. */
  keepWayHome: () => void;
  left: LeftCharacter;
};

/** After a Game restart or a Run that was cut off; null when no Save of the
 *  restarted game came. What fails is tried again by the next Run. */
export const beforeTrip = async ({
  beforeMode,
  keepWayHome,
  left,
}: BeforeTripDeps): Promise<BackFromBefore | null> => {
  try {
    const back = await beforeMode();
    if (back === null) {
      keepWayHome();
    } else if (back.broughtTo !== undefined) {
      left.set(null);
    }
    return back;
  } catch (error) {
    if (!(error instanceof OperationCancelledError)) {
      keepWayHome();
    }
    throw error;
  }
};
