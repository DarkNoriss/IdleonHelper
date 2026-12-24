// The places a Cog can lie on, as the Script sees them on the open Cogs tab:
// where to take hold of a Cog, and whether two places changed what lies on them
// (ADR 0065).
//
// Every place shows a Cog's picture whole and unscaled, so the picture that was
// on one place reads the same on the other. It is read in strips, as the red
// labels with the Flags' progress lie over parts of the Cog board and change.

import {
  sparePage,
  SPARE_PAGE,
} from "../../../../shared/construction/cog-drags";
import {
  isMaker,
  MAKER_PLACES,
} from "../../../../shared/construction/cog-moves";
import {
  BOARD_PLACES,
  COLUMNS,
  SIDE_FROM,
  SPARE_FROM,
} from "../../../../shared/construction/rules";
import type { Game, Hsv, Point } from "../../../game/game";
import { TIER_LABEL } from "../../world7/sushi-station/board-reader";

const STEP = 47;
const SIDE_STEP = 33;
const SIDE_ROWS = 12;
const SPARE_COLUMNS = 3;
const MAKER_STEP = 95;

const by = ({ x, y }: Point, dx: number, dy: number): Point => ({
  x: x + dx,
  y: y + dy,
});

/** The middle of the part of a Cog's picture that is read, by the index of the
 *  place in `CogO`. */
const pictureAt = (place: number): Point => {
  if (place < BOARD_PLACES) {
    return {
      x: 208 + STEP * (place % COLUMNS),
      y: 124 + STEP * Math.floor(place / COLUMNS),
    };
  }
  if (isMaker(place)) {
    const i = place - BOARD_PLACES;
    return {
      x: 191 + STEP * (i % MAKER_PLACES),
      y: 163 + MAKER_STEP * Math.floor(i / MAKER_PLACES),
    };
  }
  if (sparePage(place) !== null) {
    const i = (place - SPARE_FROM) % SPARE_PAGE;
    return {
      x: 23 + STEP * (i % SPARE_COLUMNS),
      y: 124 + STEP * Math.floor(i / SPARE_COLUMNS),
    };
  }
  const k = place - SIDE_FROM;
  return {
    x: k < SIDE_ROWS ? 171 : 763,
    y: 106 + SIDE_STEP * (k % SIDE_ROWS),
  };
};

/** Where a Cog is taken hold of and let go. The Spare page must show, and the
 *  shelf be open for a maker and shut for the rest. */
export const cogPoint = (place: number): Point =>
  by(pictureAt(place), 1, place >= SIDE_FROM ? 6 : 5);

// ── Reading ─────────────────────────────────────────────────────────────────

const STRIP = { width: 34, height: 6, brightV: 150 } as const;
/** From the middle of the picture. */
const PICTURE_STRIPS = [-9, -3, 3, 9];
/** The printed number, over the lower end of the picture. */
const NUMBER_STRIPS = [15, 20];
/** Where the picture's colour is taken. It tells apart what the strips do not:
 *  some Cogs differ only in colour. There every Cog's picture has a pixel, and
 *  every Small cog's. */
const COLOUR = { cog: { x: 3, y: -1 }, small: { x: -9, y: 12 } } as const;

type Box = { x0: number; x1: number; y0: number; y1: number };

/** Half of the widest label. */
const HALF = 72;
const LABEL_HEIGHT = 16;
/** The label with a Flag's progress, by its Cog slot (an index of `FlagU`). */
const flagLabel = (slot: number): Box => {
  if (slot < BOARD_PLACES) {
    const x = 208 + STEP * (slot % COLUMNS);
    const y = 93 + STEP * Math.floor(slot / COLUMNS);
    return { x0: x - HALF, x1: x + HALF, y0: y, y1: y + LABEL_HEIGHT };
  }
  const k = slot - BOARD_PLACES;
  const x = k < SIDE_ROWS ? 229 : 706;
  const y = 103 + SIDE_STEP * (k % SIDE_ROWS);
  return { x0: x - HALF, x1: x + HALF, y0: y, y1: y + LABEL_HEIGHT };
};

const isUnder = (
  { x, y }: Point,
  { width, height }: { width: number; height: number },
  { x0, x1, y0, y1 }: Box
): boolean =>
  x + width / 2 > x0 &&
  x - width / 2 < x1 &&
  y + height / 2 > y0 &&
  y - height / 2 < y1;

export type PlaceSeen = {
  /** Strips of the picture, then its colour; null for one under a label. */
  picture: (string | null)[];
  number: (string | null)[];
};

const colourOf = ({ h, s, v }: Hsv): string => `${h},${s},${v}`;

/** What two places show, from one Frame. */
export const readPlaces = async (
  game: Pick<Game, "readSlots">,
  places: readonly [from: number, to: number],
  { isSmall, flags }: { isSmall: boolean; flags: readonly number[] }
): Promise<[PlaceSeen, PlaceSeen]> => {
  const labels = flags.map(flagLabel);
  const covered = (
    point: Point,
    size: { width: number; height: number }
  ): boolean => labels.some((label) => isUnder(point, size, label));
  const colour = COLOUR[isSmall ? "small" : "cog"];
  // A Small cog has no number, and the last Side place ends at the Frame's end.
  const strips = [...PICTURE_STRIPS, ...(isSmall ? [] : NUMBER_STRIPS)];
  const { slots } = await game.readSlots({
    positions: places.flatMap((place) =>
      strips.map((dy) => by(pictureAt(place), 0, dy))
    ),
    label: TIER_LABEL,
    // Right for the last strip of the picture.
    sample: by(colour, 0, -PICTURE_STRIPS.at(-1)!),
    region: STRIP,
  });
  const seen = places.map((place, p): PlaceSeen => {
    const middle = pictureAt(place);
    const mine = slots.slice(p * strips.length, (p + 1) * strips.length);
    const texts = strips.map((dy, i) =>
      covered(by(middle, 0, dy), STRIP) ? null : String(mine[i]!.mask ?? 0)
    );
    const picture = texts.slice(0, PICTURE_STRIPS.length);
    // A free place shows the wood, whose colour is not the same everywhere.
    const isFree = mine
      .slice(0, PICTURE_STRIPS.length)
      .every(({ bright }) => bright === 0);
    return {
      picture: [
        ...picture,
        covered(by(middle, colour.x, colour.y), { width: 1, height: 1 })
          ? null
          : isFree
            ? "free"
            : colourOf(mine[PICTURE_STRIPS.length - 1]!.hsv),
      ],
      number: texts.slice(PICTURE_STRIPS.length),
    };
  });
  return seen as [PlaceSeen, PlaceSeen];
};

// ── What a drag did ─────────────────────────────────────────────────────────

/** "alike": the two places show the same before and after, whatever happened. */
export type DragSeen = "landed" | "unchanged" | "alike" | "other";

export type DragExpected = {
  /** Whether the printed number of each place has to change. */
  numbers: readonly [from: boolean, to: boolean];
  /** Whether a picture may turn into another one on the way: a joined Excogia
   *  is drawn as one Cog. */
  redrawn: boolean;
};

type Verdict = "changed" | "same" | "blind" | "other";

const verdictOf = (
  before: PlaceSeen,
  /** What comes to this place. */
  coming: PlaceSeen,
  after: PlaceSeen,
  numberChanges: boolean,
  redrawn: boolean
): Verdict => {
  const telling = before.picture.flatMap((was, i) => {
    const comes = coming.picture[i]!;
    const is = after.picture[i]!;
    return was !== null && comes !== null && is !== null && was !== comes
      ? [{ was, comes, is }]
      : [];
  });
  if (telling.length > 0) {
    if (telling.every(({ was, is }) => is === was)) {
      return "same";
    }
    return redrawn || telling.every(({ comes, is }) => is === comes)
      ? "changed"
      : "other";
  }
  const numbers = before.number.flatMap((was, i) =>
    was === null ? [] : [was !== after.number[i]]
  );
  if (numbers.some(Boolean)) {
    return "changed";
  }
  return numberChanges && numbers.length > 0 ? "same" : "blind";
};

export const dragSeen = (
  before: readonly [PlaceSeen, PlaceSeen],
  after: readonly [PlaceSeen, PlaceSeen],
  { numbers, redrawn }: DragExpected
): DragSeen => {
  const verdicts = [
    verdictOf(before[0], before[1], after[0], numbers[0], redrawn),
    verdictOf(before[1], before[0], after[1], numbers[1], redrawn),
  ];
  const told = verdicts.filter((verdict) => verdict !== "blind");
  if (told.length === 0) {
    return "alike";
  }
  return told.every((verdict) => verdict === "changed")
    ? "landed"
    : told.every((verdict) => verdict === "same")
      ? "unchanged"
      : "other";
};
