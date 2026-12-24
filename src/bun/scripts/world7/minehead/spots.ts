import type { Game, Hsv, Point } from "../../../game/game";
import { TIER_LABEL } from "../sushi-station/board-reader";

/** Pictures of one size that can stand at one place, each known by its colours
 *  at the same few points. */
export type Look<Name extends string> = {
  /** From the picture's top left corner. */
  at: readonly Point[];
  pictures: Readonly<Record<Name, readonly Hsv[]>>;
};

/** Where one of a look's pictures is expected, by its top left corner. */
export type Place<Name extends string> = { look: Look<Name>; corner: Point };

/** `matches` is the share of the points that fit the closest picture. */
export type Seen<Name extends string> = { name: Name | null; matches: number };

/** The game draws its pictures unchanged; this allows for the rounding of a
 *  hue. */
const TOLERANCE = 1;

const isSame = (a: Hsv, b: Hsv): boolean => {
  const hue = Math.abs(a.h - b.h);
  return (
    Math.min(hue, 180 - hue) <= TOLERANCE &&
    Math.abs(a.s - b.s) <= TOLERANCE &&
    Math.abs(a.v - b.v) <= TOLERANCE
  );
};

const seenIn = <Name extends string>(
  { at, pictures }: Look<Name>,
  colours: readonly Hsv[]
): Seen<Name> => {
  let best: Seen<Name> = { name: null, matches: 0 };
  for (const name of Object.keys(pictures) as Name[]) {
    const same = pictures[name].filter((c, i) => isSame(c, colours[i]!)).length;
    const matches = same / at.length;
    if (matches > best.matches) {
      best = { name: matches === 1 ? name : null, matches };
    }
  }
  return best;
};

type Groups = Record<string, readonly Place<string>[]>;
type SeenOf<Group> = Group extends readonly Place<infer Name>[]
  ? Seen<Name>[]
  : never;

/** Which picture stands at each place, all on one Frame and answered by the
 *  same groups. A picture counts only when every point fits: anything over it
 *  makes it null. */
export const readPlaces = async <G extends Groups>(
  game: Pick<Game, "readSlots">,
  groups: G
): Promise<{ [K in keyof G]: SeenOf<G[K]> }> => {
  const { slots } = await game.readSlots({
    positions: Object.values(groups)
      .flat()
      .flatMap(({ look, corner }) =>
        look.at.map(({ x, y }) => ({ x: corner.x + x, y: corner.y + y }))
      ),
    // Only the colours are used; a request needs a label all the same
    label: TIER_LABEL,
    sample: { x: 0, y: 0 },
    region: { width: 1, height: 1, brightV: 255 },
  });
  let next = 0;
  const seen = Object.entries(groups).map(([group, places]) => [
    group,
    places.map(({ look }) =>
      seenIn(
        look,
        slots.slice(next, (next += look.at.length)).map(({ hsv }) => hsv)
      )
    ),
  ]);
  return Object.fromEntries(seen) as { [K in keyof G]: SeenOf<G[K]> };
};
