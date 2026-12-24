import { describe, expect, it } from "bun:test";
import type { ConstructionSave } from "@/types/construction-save";
import { orderDrags } from "./cog-drags";
import { countDrags } from "./cog-moves";
import {
  BOARD_PLACES,
  type ConstructionCogs,
  constructionCogs,
  EMPTY,
  PLACES,
  SIDE_FROM,
  SPARE_FROM,
} from "./rules";
import { playOnPaper } from "./testing/paper-game";
import { GEM_SHOP, sampleConstruction, withCogs } from "./testing/sample";

/** Without the Spare places: where a Cog lies there does not matter. */
const laid = (layout: ArrayLike<number>): number[] =>
  Array.from(layout).filter(
    (_, place) => place < SPARE_FROM || place >= SIDE_FROM
  );

const player = (n: number) => ({ name: `Player_Hero${n}`, a: 1000 });
const cog = { name: "Cog3A00", a: 5 };
/** A Small cog for the build rate. */
const small = { name: "CogSm_0" };

/** The drags that bring these Cogs, by the place they lie on, to these places.
 *  What lies there goes to the last Spare places in `to`, which is not where
 *  it has to end. */
const drags = (
  own: Parameters<typeof withCogs>[0],
  wanted: Record<number, number>,
  { page, usable = 120 }: { page?: number; usable?: number } = {}
) => {
  const save: ConstructionSave = {
    ...withCogs(own),
    sparePlacesUsable: { atLeast: usable, exact: true },
  };
  const account = constructionCogs(save);
  const to = [...account.layout];
  for (const id of Object.values(wanted)) {
    to[id] = EMPTY;
  }
  let away = SIDE_FROM - 1;
  for (const [place, id] of Object.entries(wanted)) {
    const old = to[Number(place)]!;
    to[Number(place)] = id;
    if (old !== EMPTY) {
      to[away--] = old;
    }
  }
  const order = orderDrags(save, account, account.layout, to, page);
  expect(playOnPaper(account, account.layout, order.drags)).toEqual(
    order.layout
  );
  return {
    ...order,
    /** From, to. */
    ends: order.drags.map((drag) => [drag.from, drag.to]),
    pages: order.drags.map((drag) => drag.page),
    reached: () => expect(laid(order.layout)).toEqual(laid(to)),
  };
};

describe("the order of the drags", () => {
  it("is Side columns, characters, then page by page", () => {
    const { ends, pages, reached } = drags(
      {
        0: cog,
        1: cog,
        2: cog,
        99: player(1),
        // Pages 1, 2 and 3
        108: cog,
        110: cog,
        123: cog,
        138: small,
        228: small,
      },
      { 0: 108, 1: 123, 2: 110, 40: 99, 228: 138 }
    );
    reached();
    expect(ends[0]).toEqual([138, 228]);
    expect(ends[1]![0]).toBe(99);
    expect(ends[2]![1]).toBe(40);
    expect(pages.slice(3)).toEqual([1, 0, 0]);
  });

  it("follows a Cog that came off the board while its page shows", () => {
    const { ends, reached } = drags(
      { 0: cog, 1: cog, 108: cog, 130: cog },
      { 0: 108, 1: 0, 2: 130 }
    );
    reached();
    expect(ends).toEqual([
      [108, 0],
      [108, 1],
      [130, 2],
    ]);
  });

  it("starts at the page that shows now", () => {
    const own = { 0: cog, 1: cog, 108: cog, 213: cog };
    const wanted = { 0: 108, 1: 213 };
    expect(drags(own, wanted, { page: 0 }).pages).toEqual([0, 7]);
    expect(drags(own, wanted, { page: 6 }).pages).toEqual([7, 0]);
  });
});

describe("a character", () => {
  it("comes from a maker through a free Spare place, the shelf open then closed", () => {
    const { drags: made, reached } = drags(
      { 0: cog, 99: player(1) },
      { 0: 99 }
    );
    reached();
    expect(made).toEqual([
      { from: 99, to: 108, cog: 99, other: EMPTY, shelfOpen: true, page: 0 },
      { from: 108, to: 0, cog: 99, other: 0, shelfOpen: false, page: 0 },
    ]);
  });

  it("goes back in two drags, the first of which brings the Cog for its place", () => {
    const { ends, reached } = drags(
      { 0: player(1), 108: cog, 130: cog },
      { 0: 130, 99: 0 }
    );
    reached();
    expect(ends).toEqual([
      [130, 0],
      [130, 99],
    ]);
  });

  it("changes places with one at a maker in three drags", () => {
    const { ends, reached } = drags(
      { 0: player(1), 99: player(2) },
      { 0: 99, 99: 0 }
    );
    reached();
    expect(ends).toHaveLength(3);
  });

  it("stays when no Spare place is free to go through", () => {
    const { ends, layout, staying } = drags(
      { 0: cog, 1: cog, 99: player(1), 108: cog },
      { 0: 99, 1: 108 },
      { usable: 1 }
    );
    expect(ends).toEqual([[108, 1]]);
    expect(staying).toEqual([99]);
    expect(layout[99]).toBe(99);
    expect(layout[0]).toBe(0);
  });
});

describe("an Excogia square", () => {
  const pieces = {
    108: { name: "CogZA00" },
    130: { name: "CogZA01" },
    109: { name: "CogZA02" },
    131: { name: "CogZA03" },
  };
  const square = { 40: 108, 41: 130, 52: 109, 53: 131 };

  it("is laid in four drags one after the other", () => {
    const { drags: made, reached } = drags(
      { ...pieces, 0: cog, 1: cog, 110: cog, 132: cog },
      { ...square, 0: 110, 1: 132 }
    );
    reached();
    const four = made.flatMap((drag, i) => (drag.cog in pieces ? [i] : []));
    expect(four).toHaveLength(4);
    expect(four[3]! - four[0]!).toBe(3);
  });

  it("makes way for a character without being torn apart", () => {
    // The character on 40 goes to a maker, and a piece comes for its place.
    const { ends, reached } = drags(
      { ...pieces, 40: player(1) },
      { ...square, 99: 40 }
    );
    reached();
    expect(ends).toHaveLength(5);
    expect(ends[3]).toEqual([108, 40]);
    expect(ends[4]).toEqual([108, 99]);
  });
});

describe("any two layouts of the Sample Save", () => {
  const SAVE = sampleConstruction(GEM_SHOP);
  const ACCOUNT = constructionCogs(SAVE);

  const random = (seed: number) => () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
  const swapped = (
    { cogs, layout }: ConstructionCogs,
    seed: number
  ): number[] => {
    const next = random(seed);
    const to = [...layout];
    const usable = SPARE_FROM + SAVE.sparePlacesUsable.atLeast;
    const fits = (id: number, place: number): boolean => {
      const one = id === EMPTY ? null : cogs[id]!;
      return (
        !one ||
        (one.small
          ? place >= SPARE_FROM
          : one.kind === "player"
            ? place < SPARE_FROM
            : place < BOARD_PLACES ||
              (place >= SPARE_FROM && place < SIDE_FROM))
      );
    };
    const move = (a: number, b: number) => {
      if (fits(to[a]!, b) && fits(to[b]!, a)) {
        [to[a], to[b]] = [to[b]!, to[a]!];
      }
    };
    for (let i = 0; i < 60; i++) {
      const a = Math.floor(next() * PLACES);
      const b = Math.floor(next() * PLACES);
      if (
        [a, b].every((place) => place < usable || place >= SIDE_FROM) &&
        // Characters move to and from the makers often
        (i % 3 > 0 || Math.min(a, b) < SPARE_FROM)
      ) {
        move(a, b);
      }
      const maker = BOARD_PLACES + Math.floor(next() * 12);
      if (i % 5 === 0) {
        const id = to[maker]!;
        const place = Math.floor(next() * BOARD_PLACES);
        const free = to.indexOf(EMPTY, SPARE_FROM);
        if (
          id !== EMPTY &&
          cogs[to[place]!]?.kind !== "player" &&
          free < usable
        ) {
          to[free] = to[place]!;
          to[place] = id;
          to[maker] = EMPTY;
        }
      }
    }
    return to;
  };

  it("are played as planned, in few drags, a character's two together", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const to = swapped(ACCOUNT, seed);
      const {
        drags: made,
        layout,
        staying,
      } = orderDrags(SAVE, ACCOUNT, ACCOUNT.layout, to);
      expect(playOnPaper(ACCOUNT, ACCOUNT.layout, made)).toEqual(layout);
      expect(staying).toEqual([]);
      expect(laid(layout)).toEqual(laid(to));

      const isMaker = (place: number) =>
        place >= BOARD_PLACES && place < SPARE_FROM;
      const crossing = to.filter(
        (id, place) =>
          id !== EMPTY &&
          id !== place &&
          isMaker(place) !== isMaker(id) &&
          (place < SPARE_FROM || place >= SIDE_FROM)
      ).length;
      expect(made.length).toBeLessThanOrEqual(
        countDrags(ACCOUNT.layout, to) + crossing
      );
      for (const [i, { from, to: end, cog: id }] of made.entries()) {
        if (isMaker(from) && !isMaker(end)) {
          expect(made[i + 1]!.cog).toBe(id);
        }
      }
    }
  });
});
