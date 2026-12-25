// The proof of the Cogs on one page of Spare places, for the display that
// shows (ADR 0081): all of them hold on the same Frames, or none is proven. The
// page number is read after them, as the game can turn a page late (ADR 0084).

import { spareOf, sparePage } from "../../../../shared/construction/cog-drags";
import { placeText } from "../../../../shared/construction/place-words";
import type { RuleCog } from "../../../../shared/construction/rules";
import {
  isSmallCog,
  type NumberMode,
  readNumbers,
  spareNumber,
} from "./cog-numbers";
import { readSparePictures, type SpareSeen } from "./construction-screen";
import { readOnPage, type ScreenDeps } from "./way-in";

/** A Cog that may go, by the place where it lies. */
export type Goer = { place: number; cog: RuleCog };

export const pictureOf = ({ kind }: RuleCog): SpareSeen =>
  kind === "jewel" || kind === "small" ? kind : "cog";

/** What one Frame, by its hash, says against the Cogs. */
type Look = { doubt: string | null; frame: string | undefined };

/** Something may lie over a Cog for a moment. */
const PROOF_MS = 2000;
const POLL_MS = 100;

/** Why one of these Cogs, all of one page, may not be the one that the Save has
 *  there; null when each of them is proven. The display must show. What is seen
 *  on another page tells nothing: that is turned back. */
export const findPageDoubt = async (
  deps: ScreenDeps,
  mode: NumberMode,
  onPage: readonly Goer[]
): Promise<string | null> => {
  const { game, now, wait } = deps;
  const page = sparePage(onPage[0]!.place)! + 1;
  const numbers = onPage
    .filter(({ cog }) => !cog.small)
    .map(({ place, cog }) => ({ place, number: spareNumber(cog, mode) }));

  const readLetters = async (): Promise<Look> => {
    const { printed, frame } = await readNumbers(game, numbers);
    const wrong = numbers[printed.indexOf(false)];
    return {
      frame,
      doubt:
        wrong === undefined
          ? null
          : `the Cog on ${placeText(wrong.place)} does not show ${wrong.number}, which the Save gives for it`,
    };
  };
  const readPictures = async (): Promise<Look> => {
    const { pictures, frame } = await readSparePictures(game);
    for (const { place, cog } of onPage) {
      const picture = pictures[spareOf(place)]!;
      if (picture.seen !== pictureOf(cog)) {
        return {
          frame,
          doubt: `the picture on ${placeText(place)} is not that of the Cog in the Save`,
        };
      }
      if (cog.small && !isSmallCog(picture, cog)) {
        return {
          frame,
          doubt: `the Small cog on ${placeText(place)} is not the one in the Save`,
        };
      }
    }
    return { frame, doubt: null };
  };

  const end = now() + PROOF_MS;
  const tryOnce = async (): Promise<string | null> => {
    const hasNumbers = numbers.length > 0;
    const read = hasNumbers ? readLetters : readPictures;
    const first = await read();
    if (first.doubt !== null) {
      return first.doubt;
    }
    if (hasNumbers) {
      const { doubt } = await readPictures();
      if (doubt !== null) {
        return doubt;
      }
    }
    // What holds may still be the page or the display before, so it is looked
    // at again. The same picture again tells nothing new: the game draws only
    // so often, and stalls.
    for (;;) {
      const later = await read();
      if (later.doubt !== null || later.frame !== first.frame) {
        return later.doubt;
      }
      if (now() >= end) {
        return "the picture of the game stands still";
      }
      await wait(POLL_MS);
    }
  };

  for (;;) {
    const isLast = now() >= end;
    const seen = await readOnPage(deps, page, async () => ({
      doubt: await tryOnce(),
    }));
    const doubt =
      seen === null
        ? `page ${page} of the Spare places does not read`
        : seen.doubt;
    if (doubt === null || isLast) {
      return doubt;
    }
    await wait(POLL_MS);
  }
};
