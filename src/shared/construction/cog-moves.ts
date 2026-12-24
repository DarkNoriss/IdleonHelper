/**
 * What the game allows of a Cog layout, and what a new one costs in drags.
 * The rules module asks neither.
 */
import type { ConstructionSave } from "@/types/construction-save";
import { characterRoles } from "./characters";
import { flagSlots } from "./cog-slots";
import { COG_MAKERS } from "./makers";
import {
  BOARD_PLACES,
  type ConstructionCogs,
  EMPTY,
  SIDE_FROM,
  SPARE_FROM,
} from "./rules";
import { surplusCogs } from "./surplus";

export const MAKER_PLACES = 3;

/** Which maker a place belongs to; only for the places of the makers. */
export const makerAt = (place: number): number =>
  Math.floor((place - BOARD_PLACES) / MAKER_PLACES);

export const isMaker = (place: number): boolean =>
  place >= BOARD_PLACES && place < SPARE_FROM;

/**
 * The fewest drags from one layout to another. A drag puts one Cog where it
 * belongs, and the last one of a ring of Cogs gets there by itself. A character
 * from a maker whose place holds a Cog costs two, as that Cog needs a free
 * Spare place.
 */
export const countDrags = (
  from: ArrayLike<number>,
  to: ArrayLike<number>
): number => {
  const goesTo = new Int16Array(to.length).fill(EMPTY);
  let drags = 0;
  for (let place = 0; place < to.length; place++) {
    const id = to[place]!;
    if (id !== EMPTY && id !== from[place]) {
      goesTo[id] = place;
      drags++;
    }
  }
  // Each Cog's place is forgotten once it is followed.
  for (let first = 0; first < goesTo.length; first++) {
    let id = first;
    while (id !== EMPTY && goesTo[id] !== EMPTY) {
      const place = goesTo[id]!;
      goesTo[id] = EMPTY;
      id = from[place]!;
      if (id === first) {
        drags--;
      }
    }
  }
  return drags;
};

/** The most a maker's speed is raised above its characters' own build rate.
 *  A guess: the Save does not give it, and it was measured once, at 10. */
const MAKER_BOOST = 20;
const DAY_HOURS = 24;

export type CogRules = {
  /** Whether what lies on this place may move, and another come there. */
  free: Readonly<Uint8Array>;
  /** Whether the game takes this Cog on this place. */
  takes(id: number, place: number): boolean;
  /** How many characters must stay at each maker. */
  stay: readonly number[];
};

/** What may move, seen from a layout. It depends on nothing but the Save and
 *  that layout. */
export const cogRules = (
  save: ConstructionSave,
  account: ConstructionCogs,
  layout: ArrayLike<number>,
  scope: "all" | "board"
): CogRules => {
  const { cogs } = account;
  const isPlayer = (id: number): boolean => cogs[id]?.kind === "player";
  const free = new Uint8Array(layout.length);
  const open = (place: number): void => {
    const id = layout[place]!;
    free[place] = Number(id === EMPTY || cogs[id]?.known === true);
  };

  const flagged = new Set([...save.flags, ...flagSlots(save)]);
  for (const slot of save.board) {
    if (slot.open === true && !flagged.has(slot.slot)) {
      open(slot.place);
    }
  }
  const surplus = new Set(
    surplusCogs(save, { ...account, layout: Array.from(layout) })
  );
  const spares = SPARE_FROM + save.sparePlacesUsable.atLeast;
  for (let place = SPARE_FROM; place < spares; place++) {
    if (!surplus.has(place)) {
      open(place);
    }
  }
  if (scope === "all") {
    // Only an account with neither a Divine Knight nor a Royal Guardian leaves
    // it to the search who makes Cogs (ADR 0066).
    if (characterRoles(save, account)?.board.size === 0) {
      for (let place = BOARD_PLACES; place < SPARE_FROM; place++) {
        open(place);
      }
    }
    for (const slot of save.sideColumns) {
      if (
        save.sideColumnsOpen === true &&
        slot.open === true &&
        !flagged.has(slot.slot)
      ) {
        open(slot.place);
      }
    }
  }

  // The Save does not say which level belongs to which Player cog. One is sure
  // to be high enough for a maker when it is at that one or a better one, or
  // when every character is.
  const levels = save.characters.map(({ level }) => level);
  const lowest = levels.some((level) => level === null)
    ? 0
    : Math.min(...(levels as number[]));
  const provenMaker = new Map<number, number>();
  for (let place = BOARD_PLACES; place < SPARE_FROM; place++) {
    provenMaker.set(layout[place]!, makerAt(place));
  }
  const highEnough = (id: number, maker: number): boolean =>
    lowest > COG_MAKERS[maker]!.aboveLevel ||
    (provenMaker.get(id) ?? -1) >= maker;

  return {
    free,
    stay: charactersThatStay(save, account, layout),
    takes: (id, place) => {
      if (id === EMPTY || layout[place] === id) {
        return true;
      }
      if (isPlayer(id)) {
        return (
          place < BOARD_PLACES ||
          (isMaker(place) && highEnough(id, makerAt(place)))
        );
      }
      return cogs[id]?.small
        ? place >= SPARE_FROM
        : place < BOARD_PLACES || (place >= SPARE_FROM && place < SIDE_FROM);
    },
  };
};

/** For an account whose search may move them (ADR 0063).
 *  One always stays at the best maker. At another the last one may leave only
 *  when its next Cog is more than a day away. */
const charactersThatStay = (
  save: ConstructionSave,
  { cogs }: ConstructionCogs,
  layout: ArrayLike<number>
): number[] => {
  const working = COG_MAKERS.map(
    (_, maker) =>
      Array.from({ length: MAKER_PLACES }, (__, i) =>
        Number(layout[BOARD_PLACES + maker * MAKER_PLACES + i] !== EMPTY)
      ).filter(Boolean).length
  );
  const bestLevel = Math.max(0, ...save.characters.map((c) => c.level ?? 0));
  const best = COG_MAKERS.findLastIndex(
    ({ aboveLevel }, maker) => bestLevel > aboveLevel || working[maker]! > 0
  );
  // The fastest character, so that the answer is the same whoever is there.
  const fastest = Math.max(
    0,
    ...cogs.map((cog) => (cog?.kind === "player" ? cog.own.buildRate : 0))
  );
  return COG_MAKERS.map(({ base, growth }, maker) => {
    if (working[maker] === 0) {
      return 0;
    }
    const { progress, waiting } = save.makers[maker]!;
    if (maker === best || progress === null || waiting === null) {
      return 1;
    }
    const left = base * growth ** waiting - progress;
    return left > DAY_HOURS * MAKER_BOOST * fastest ? 0 : 1;
  });
};
