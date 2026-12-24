// Who stays on the Cog board and who makes Cogs (ADR 0066).
import { describe, expect, it } from "bun:test";
import type { ConstructionSave } from "@/types/construction-save";
import { characterRoles } from "./characters";
import { constructionCogs, EMPTY } from "./rules";
import { seatCharacters } from "./seats";
import { classes, sampleConstruction, withCogs } from "./testing/sample";

const seats = (save: ConstructionSave) => {
  const account = constructionCogs(save);
  return seatCharacters(save, account, account.layout);
};
/** The place of each id. */
const placesOf = (save: ConstructionSave, ids: number[]): number[] => {
  const { layout } = seats(save);
  return ids.map((id) => layout.indexOf(id));
};

/** A Player cog; the build rate of its own is `a`. */
const player = (n: number, a: number) => ({ name: `Player_Hero${n}`, a });
/** `Lv0_<char>` with only the Construction level: 200 for those not named. */
const levels = (...list: number[]) =>
  Object.fromEntries(
    Array.from({ length: 11 }, (_, i) => [
      `Lv0_${i}`,
      Array.from({ length: 9 }, () => list[i] ?? 200),
    ])
  );
const MAKER = { nooby: 96, decent: 99, superb: 102, ulti: 105 };

describe("the Sample Save", () => {
  const save = sampleConstruction();

  it("has its two builders on the board, by their build rates", () => {
    const { board, makers } = characterRoles(save, constructionCogs(save))!;
    expect([...board].sort((a, b) => a - b)).toEqual([57, 58]);
    expect(makers.size).toBe(9);
    // The one of level 1 is the one that builds next to nothing.
    expect(makers.get(97)).toBe(1);
    expect(
      Math.min(...[...makers].flatMap(([id, l]) => (id === 97 ? [] : [l])))
    ).toBe(2564);
  });

  it("needs one character at a better maker, and no other moved", () => {
    const { layout } = constructionCogs(save);
    const after = seats(save);
    const moved = layout.flatMap((id, place) =>
      id !== EMPTY && after.layout[place] !== id
        ? [[place, after.layout.indexOf(id)]]
        : []
    );
    expect(moved).toEqual([[96, 100]]);
    expect(after.staying).toEqual([]);
  });
});

describe("the characters that are no builders", () => {
  it("fill the makers from the best down, the fastest first", () => {
    const save = withCogs(
      {
        40: player(1, 9000),
        41: player(2, 5),
        42: player(3, 4),
        43: player(4, 3),
        108: player(5, 2),
      },
      { ...classes(12), ...levels() }
    );
    expect(placesOf(save, [40, 41, 42, 43, 108])).toEqual([
      40,
      MAKER.ulti,
      MAKER.ulti + 1,
      MAKER.ulti + 2,
      MAKER.superb,
    ]);
  });

  it("go only where their level is high enough", () => {
    const save = withCogs(
      {
        40: player(1, 9000),
        41: player(2, 50),
        42: player(3, 40),
        43: player(4, 3),
      },
      // The lowest levels are taken to be those of the slowest.
      { ...classes(12), ...levels(200, 70, 40, 14) }
    );
    expect(placesOf(save, [41, 42, 43])).toEqual([
      MAKER.ulti,
      MAKER.superb,
      MAKER.nooby,
    ]);
  });

  it("stay at a maker as good as the one with room", () => {
    const save = withCogs(
      { 40: player(1, 9000), 107: player(2, 50) },
      { ...classes(12), ...levels() }
    );
    expect(placesOf(save, [107])).toEqual([107]);
  });
});

describe("a builder", () => {
  const plain = { name: "Cog3A00", a: 5 };

  it("comes from its maker, and a character moves up to its place", () => {
    const save = withCogs(
      { 102: player(2, 50), 105: player(1, 9000) },
      { ...classes(16), ...levels() }
    );
    const [builder, other] = placesOf(save, [105, 102]);
    expect(builder).toBeLessThan(96);
    expect(other).toBe(MAKER.ulti);
  });

  it("takes a Cog's place on a full board, which goes to a Spare place", () => {
    const save = oneOpen(
      withCogs({ 40: plain, 105: player(1, 9000) }, classes(12))
    );
    expect(placesOf(save, [105, 40])).toEqual([40, 108]);
  });

  it("stays when neither a place nor a Spare place is free", () => {
    const save = {
      ...oneOpen(withCogs({ 40: plain, 105: player(1, 9000) }, classes(12))),
      sparePlacesUsable: { atLeast: 0, exact: true },
    };
    expect(seats(save).staying).toEqual([105]);
    expect(placesOf(save, [105, 40])).toEqual([105, 40]);
  });

  it("comes on by the Spare place that another character leaves", () => {
    const save = {
      ...oneOpen(
        withCogs(
          { 40: plain, 105: player(1, 9000), 108: player(2, 50) },
          { ...classes(12), ...levels() }
        )
      ),
      sparePlacesUsable: { atLeast: 1, exact: true },
    };
    expect(seats(save).staying).toEqual([]);
    expect(placesOf(save, [105, 40, 108])).toEqual([40, 108, MAKER.ulti + 1]);
  });
});

const oneOpen = (save: ConstructionSave): ConstructionSave => ({
  ...save,
  board: save.board.map((slot) => ({
    ...slot,
    open: slot.place === 40,
    filled: slot.place === 40 ? null : 0,
  })),
});

describe("nobody is moved", () => {
  const cogs = { 40: player(1, 9000), 41: player(2, 50) };
  const layoutOf = (save: ConstructionSave) => Array.from(seats(save).layout);

  it("without a Divine Knight or Royal Guardian", () => {
    const save = withCogs(cogs);
    expect(characterRoles(save, constructionCogs(save))?.board.size).toBe(0);
    expect(layoutOf(save)).toEqual([...constructionCogs(save).layout]);
  });

  it("when a class cannot be read", () => {
    const save = withCogs(cogs, classes(12, ""));
    expect(characterRoles(save, constructionCogs(save))).toBeNull();
    expect(layoutOf(save)).toEqual([...constructionCogs(save).layout]);
  });

  it("when a Player cog cannot be read", () => {
    const save = withCogs(cogs, {
      ...classes(12),
      CogM: JSON.stringify({ 40: cogs[40] }),
    });
    expect(characterRoles(save, constructionCogs(save))).toBeNull();
    expect(layoutOf(save)).toEqual([...constructionCogs(save).layout]);
  });
});
