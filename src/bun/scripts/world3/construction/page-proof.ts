// The proof of the Cogs on one page of Spare places, for the display that
// shows (ADR 0081): all of them hold on the same Frames, or none is proven.

import { SPARE_PAGE } from "../../../../shared/construction/cog-drags";
import { placeText } from "../../../../shared/construction/place-words";
import {
  type RuleCog,
  SPARE_FROM,
} from "../../../../shared/construction/rules";
import type { Game } from "../../../game/game";
import {
  isSmallCog,
  type NumberMode,
  readNumbers,
  spareNumber,
} from "./cog-numbers";
import { readSparePictures, type SpareSeen } from "./construction-screen";

/** A Cog that may go, by the place where it lies. */
export type Goer = { place: number; cog: RuleCog };

export const spareOf = (place: number): number =>
  (place - SPARE_FROM) % SPARE_PAGE;

export const pictureOf = ({ kind }: RuleCog): SpareSeen =>
  kind === "jewel" || kind === "small" ? kind : "cog";

export type ProofDeps = {
  game: Pick<Game, "readSlots" | "readTexts">;
  now: () => number;
  wait: (ms: number) => Promise<void>;
};

/** Something may lie over a Cog for a moment. */
const PROOF_MS = 2000;
const POLL_MS = 100;

/** Why one of these Cogs may not be the one that the Save has there; null when
 *  each of them is proven. Their page and the display must show. */
export const findPageDoubt = async (
  { game, now, wait }: ProofDeps,
  mode: NumberMode,
  onPage: readonly Goer[]
): Promise<string | null> => {
  const numbers = onPage
    .filter(({ cog }) => !cog.small)
    .map(({ place, cog }) => ({ place, number: spareNumber(cog, mode) }));

  /** The Frame of the last letters. */
  let lastFrame: string | undefined;
  const lettersDoubt = async (): Promise<string | null> => {
    const { printed, frame } = await readNumbers(game, numbers);
    lastFrame = frame;
    const wrong = numbers[printed.indexOf(false)];
    return wrong === undefined
      ? null
      : `the Cog on ${placeText(wrong.place)} does not show ${wrong.number}, which the Save gives for it`;
  };
  const picturesDoubt = async (): Promise<string | null> => {
    const pictures = await readSparePictures(game);
    for (const { place, cog } of onPage) {
      const picture = pictures[spareOf(place)]!;
      if (picture.seen !== pictureOf(cog)) {
        return `the picture on ${placeText(place)} is not that of the Cog in the Save`;
      }
      if (cog.small && !isSmallCog(picture, cog)) {
        return `the Small cog on ${placeText(place)} is not the one in the Save`;
      }
    }
    return null;
  };
  /** Letters that hold may still be of the page or the display before, so
   *  they are looked at again. The same picture again tells nothing new: the
   *  game draws only so often, and stalls. */
  const laterLettersDoubt = async (end: number): Promise<string | null> => {
    const first = lastFrame;
    for (;;) {
      const isLast = now() >= end;
      const doubt = await lettersDoubt();
      if (doubt !== null || first === undefined || lastFrame !== first) {
        return doubt;
      }
      if (isLast) {
        return "the picture of the game stands still";
      }
      await wait(POLL_MS);
    }
  };

  for (const end = now() + PROOF_MS; ;) {
    const isLast = now() >= end;
    const doubt =
      numbers.length === 0
        ? ((await picturesDoubt()) ?? (await picturesDoubt()))
        : ((await lettersDoubt()) ??
          (await picturesDoubt()) ??
          (await laterLettersDoubt(end)));
    if (doubt === null || isLast) {
      return doubt;
    }
    await wait(POLL_MS);
  }
};
