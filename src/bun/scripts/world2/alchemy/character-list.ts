// The characters at the right of the Alchemy screen (#654, #698): six on a
// page, each with what it does here. Read from fixed pixels of a Frame
// (ADR 0064); null is "cannot tell".
//
// The game hides the list while the panel of an active Bubble is open.

import type { AlchemyPost } from "../../../../types/alchemy";
import type { Game, Hsv, Point, SlotRead } from "../../../game/game";
import { isNear, readAt } from "./alchemy-screen";
import {
  CHARACTER_PAGES,
  LEVEL_PICTURE,
  POST_PICTURES,
  SIGIL_POSTS,
  SIGIL_POSTS_OFF,
} from "./panel-marks";

export const CHARACTERS_ON_PAGE = 6;
const ROW_STEP = 69;

const inRow = (row: number, { x, y }: Point): Point => ({
  x,
  y: y + ROW_STEP * row,
});

const PAGE = {
  point: { x: 875, y: 475 },
  piece: { width: 64, height: 12, brightV: 200 },
} as const;
/** The mortar beside a character's Alchemy level. */
const LEVEL = {
  point: { x: 937, y: 98 },
  piece: { width: 24, height: 20, brightV: 200 },
} as const;
const SIGIL = {
  point: { x: 892, y: 79 },
  piece: { width: 80, height: 14, brightV: 200 },
} as const;

/**
 * The picture after "12.3K/HR". The text is centred, so the picture stands
 * further right the longer it is: from two letters to "+99.9K%/HR".
 */
const PICTURE = {
  xs: Array.from({ length: 48 }, (_, i) => 891 + i),
  y: 75,
  piece: { width: 16, height: 10, brightV: 200 },
} as const;

/** "empty" is a row without a character. */
export type CharacterRow = AlchemyPost | "empty";

export type CharacterList = {
  /** From 1. */
  page: number | null;
  /** The posts of the six rows. Sigils count from 0 as in the Save, one less
   *  than the list says. */
  rows: (CharacterRow | null)[];
  /** Whether lab bonus 12 is on, by the colour of the Sigils. null when nobody
   *  stands at one. */
  sigilsCharge: boolean | null;
};

/** Of a row with nobody in it. */
const isPlain = ({ h, s, v }: Hsv): boolean =>
  isNear(h, 106) && isNear(s, 32) && isNear(v, 118);

const postOfPicture = (looks: SlotRead[]): AlchemyPost | null => {
  const posts = looks.flatMap(({ mask, hsv }): AlchemyPost[] => {
    if (!mask) {
      return [];
    }
    if (mask === POST_PICTURES.nobody) {
      return ["none"];
    }
    const liquid = POST_PICTURES.liquids.indexOf(mask);
    if (liquid !== -1) {
      return [{ at: "liquid", liquid }];
    }
    const cauldron = POST_PICTURES.cauldrons.findIndex(
      (one) =>
        one.mask === mask && hsv.s > 120 && Math.abs(hsv.h - one.hue) <= 3
    );
    return cauldron === -1 ? [] : [{ at: "cauldron", cauldron }];
  });
  return posts.length === 1 ? posts[0]! : null;
};

/**
 * Each row's post and the page. A row at a cauldron, at a liquid or without a
 * post is game code: on the Frames of #654 all stood at Sigils. So is a Sigil
 * in red, as the list shows it without lab bonus 12.
 */
export const readCharacterList = async (
  game: Pick<Game, "readSlots">
): Promise<CharacterList> => {
  const rows = Array.from({ length: CHARACTERS_ON_PAGE }, (_, row) => row);
  const [page] = await readAt(game, [PAGE.point], PAGE.piece);
  const levels = await readAt(
    game,
    rows.map((row) => inRow(row, LEVEL.point)),
    LEVEL.piece
  );
  const sigils = await readAt(
    game,
    rows.map((row) => inRow(row, SIGIL.point)),
    SIGIL.piece
  );
  const pictures = await readAt(
    game,
    rows.flatMap((row) =>
      PICTURE.xs.map((x) => inRow(row, { x, y: PICTURE.y }))
    ),
    PICTURE.piece
  );
  const pageIndex = CHARACTER_PAGES.indexOf(page!.mask ?? 0);
  const isIn = (marks: readonly number[]) =>
    sigils.some(({ mask }) => mask && marks.includes(mask));
  const [on, off] = [isIn(SIGIL_POSTS), isIn(SIGIL_POSTS_OFF)];
  return {
    sigilsCharge: on === off ? null : on,
    page: pageIndex === -1 ? null : pageIndex + 1,
    rows: rows.map((row) => {
      const [level, words] = [levels[row]!, sigils[row]!];
      if (level.mask !== LEVEL_PICTURE) {
        return level.bright === 0 && words.bright === 0 && isPlain(level.hsv)
          ? "empty"
          : null;
      }
      const mask = words.mask ?? 0;
      const sigil = Math.max(
        SIGIL_POSTS.indexOf(mask),
        SIGIL_POSTS_OFF.indexOf(mask)
      );
      const from = PICTURE.xs.length * row;
      return sigil !== -1
        ? { at: "sigil", sigil }
        : postOfPicture(pictures.slice(from, from + PICTURE.xs.length));
    }),
  };
};
