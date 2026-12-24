// The character the game froze with (#461): what is kept of it at the proof,
// before anything is closed, and whether it is the one in play again. Its name
// is compared as a picture and never read; the picture is never logged.

import { errorMessage } from "../../shared/error-message";
import type { Game } from "../game/game";
import type { GameControl, NamePicture, NameSeen } from "../game/game-control";
import { characterPlace, type LocalSave } from "../local-save/local-save";
import { readAuto } from "../scripts/game-nav/auto";
import {
  type CancellationToken,
  createCancellationToken,
  delay,
} from "../utils/cancellation-token";
import { logger } from "../utils/logger";

export type KeptCharacter = {
  /** The picture of its name on the Frame of the proof; null when that shows no bar. */
  readonly name: NamePicture | null;
  /** AUTO on the Frame of the proof; null when its button is not there. */
  readonly auto: "on" | "off" | null;
  /** Its place in the Local save's list of `count` names, from 0; null when
   *  it is not in it. */
  readonly place: { readonly index: number; readonly count: number } | null;
  /**
   * Its name as the Local save has it, for the player to read; null when
   * unknown. The save may be older than a switch of the character shortly
   * before the freeze, so nothing is decided by it. Not for the log.
   */
  readonly calledInSave: string | null;
};

const orNull = async <T>(
  what: string,
  work: () => Promise<T>
): Promise<T | null> => {
  try {
    return await work();
  } catch (error) {
    logger.warn(`freeze: ${what} is not known - ${errorMessage(error)}`);
    return null;
  }
};

/** Takes what is to be kept from the Frame of the proof and the save of the proof. */
export const keepCharacter = async ({
  game,
  control,
  save,
}: {
  game: Pick<Game, "look">;
  control: Pick<GameControl, "keepName">;
  save: LocalSave;
}): Promise<KeptCharacter> => {
  const name = await orNull("the name in the bar", control.keepName);
  const auto = await orNull("AUTO", () => readAuto(game));
  const index = characterPlace(save);
  logger.log(
    `freeze: kept of the character: its name ${name === null ? "no" : "yes"}, AUTO ${auto ?? "unknown"}, its place ${index === null ? "no" : "yes"}`
  );
  return {
    name,
    auto,
    place: index === null ? null : { index, count: save.names.length },
    calledInSave: save.character,
  };
};

/** The bar is there with the map; a Frame without it is looked at again this long. */
const BAR_WITHIN_MS = 5000;
const BAR_POLL_MS = 500;

/** Whether the bar shows the kept name; `none` when no bar came in time. */
export const compareInBar = async (
  control: Pick<GameControl, "compareName">,
  name: NamePicture,
  token: CancellationToken = createCancellationToken()
): Promise<NameSeen> => {
  const end = Date.now() + BAR_WITHIN_MS;
  for (;;) {
    const seen = await control.compareName(name, "bar");
    if (seen !== "none" || Date.now() >= end) {
      return seen;
    }
    await delay(BAR_POLL_MS, token);
  }
};
