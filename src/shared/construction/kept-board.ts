/** A Cog board and its Side columns written down so that a later Save can be
 *  held against it: by what each Cog is, as a Save says only where it lies. */
import type {
  Cog,
  CogNumbers,
  ConstructionSave,
} from "@/types/construction-save";
import { EMPTY, PLACES, SIDE_FROM, SPARE_FROM } from "./rules";

export type KeptCog = {
  /** The index in `CogO`. */
  place: number;
  /** The game's name of the Cog. A character's is not written down: only a
   *  number made of it, which the same character gives again. */
  name: string;
  /** Null for a character and a Small cog. */
  numbers: CogNumbers | null;
};

/** What lies on the Cog board, at the makers and in the Side columns. */
export type KeptBoard = { cogs: KeptCog[] };

const FNV_START = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

const numberOf = (text: string): string => {
  let hash = FNV_START;
  for (const letter of text) {
    hash = Math.imul(hash ^ letter.codePointAt(0)!, FNV_PRIME);
  }
  return (hash >>> 0).toString(16);
};

const kept = (place: number, cog: Cog): KeptCog =>
  cog.kind === "player"
    ? { place, name: `player ${numberOf(cog.character)}`, numbers: null }
    : {
        place,
        name: cog.name,
        numbers: cog.kind === "small" ? null : cog.numbers,
      };

/** The Yin and Yang Cogs' numbers follow the characters' levels. */
const CHANGES = /^Cog(Y|ZA)/;

const keyOf = ({ name, numbers }: KeptCog): string =>
  JSON.stringify([
    name,
    numbers === null || CHANGES.test(name)
      ? null
      : Object.entries(numbers).sort(([a], [b]) => a.localeCompare(b)),
  ]);

/** Every Cog of a Save by its id, which is its place there. Null for one that
 *  does not read. */
export const savedCogs = (
  save: Pick<
    ConstructionSave,
    "board" | "makers" | "sparePlaces" | "sideColumns"
  >
): (KeptCog | "empty" | null)[] => {
  const cogs: (KeptCog | "empty" | null)[] = Array.from(
    { length: PLACES },
    () => null
  );
  for (const { place, cog } of [
    ...save.board,
    ...save.makers.flatMap(({ places }) => places),
    ...save.sparePlaces,
    ...save.sideColumns,
  ]) {
    cogs[place] = cog === null || cog === "empty" ? cog : kept(place, cog);
  }
  return cogs;
};

const COUNTED = Array.from({ length: PLACES }, (_, place) => place).filter(
  (place) => place < SPARE_FROM || place >= SIDE_FROM
);

/** Writes down a layout of a Save's Cogs. */
export const keepBoard = (
  save: ConstructionSave,
  layout: ArrayLike<number>
): KeptBoard => {
  const cogs = savedCogs(save);
  return {
    cogs: COUNTED.flatMap((place) => {
      const cog = layout[place] === EMPTY ? null : cogs[layout[place]!];
      return cog && cog !== "empty" ? [{ ...cog, place }] : [];
    }),
  };
};

/** Whether a later Save has every Cog that counts where a layout of an earlier
 *  one has it. */
export const liesAs = (
  save: ConstructionSave,
  layout: ArrayLike<number>,
  later: ConstructionSave
): boolean => {
  const was = keepBoard(save, layout).cogs.map((cog) => [
    cog.place,
    keyOf(cog),
  ]);
  const is = savedCogs(later).flatMap((cog, place) =>
    cog && cog !== "empty" && COUNTED.includes(place)
      ? [[place, keyOf(cog)]]
      : []
  );
  return JSON.stringify(was) === JSON.stringify(is);
};

/** The layout that lays a kept board again from where the Cogs of a Save lie
 *  now, and how many of its Cogs are not there any more. */
export const layoutOfKept = (
  save: ConstructionSave,
  now: ArrayLike<number>,
  { cogs }: KeptBoard
): { layout: number[]; missing: number } => {
  const ids = new Map<string, number[]>();
  for (const [id, cog] of savedCogs(save).entries()) {
    if (cog && cog !== "empty") {
      const key = keyOf(cog);
      ids.set(key, [...(ids.get(key) ?? []), id]);
    }
  }
  const layout = Array.from(now);
  for (const place of COUNTED) {
    layout[place] = EMPTY;
  }
  const left: KeptCog[] = [];
  const take = (cog: KeptCog, id: number): void => {
    layout[cog.place] = id;
    const same = ids.get(keyOf(cog))!;
    same.splice(same.indexOf(id), 1);
  };
  // Those that lie there already stay.
  for (const cog of cogs) {
    const id = now[cog.place]!;
    if (ids.get(keyOf(cog))?.includes(id)) {
      take(cog, id);
    } else {
      left.push(cog);
    }
  }
  let missing = 0;
  for (const cog of left) {
    const id = ids.get(keyOf(cog))?.[0];
    if (id === undefined) {
      missing++;
    } else {
      take(cog, id);
    }
  }
  return { layout, missing };
};
