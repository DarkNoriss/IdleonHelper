import { describe, expect, it } from "bun:test";
import { freeSparePlaces, sparePlacesKeptFree } from "./spare-places";
import { withCogs } from "./testing/sample";

const OTHER_SOURCES = {
  BribeStatus: JSON.stringify(Array.from({ length: 41 }, () => 0)),
  CauldronInfo: JSON.stringify([{}, {}, {}, {}, { 31: 0 }]),
};
const COG = { name: "Cog0A00", a: 5 };

describe("the free Spare places", () => {
  it("are those of the 23 every account has that hold no Cog", () => {
    expect(freeSparePlaces(withCogs({ 108: COG }, OTHER_SOURCES))).toEqual({
      atLeast: 22,
      atMost: 22,
    });
  });

  it("may be more while a source of Spare places is unknown", () => {
    const save = withCogs({ 108: COG }, { ...OTHER_SOURCES, BribeStatus: "" });
    expect(freeSparePlaces(save)).toEqual({ atLeast: 22, atMost: 119 });
  });
});

describe("the Spare places kept free", () => {
  // 8 on the account of the research, with its 2 Small cogs a day.
  it.each([
    [2, 8],
    [0, 4],
    [null, null],
  ])("with %p Small cogs a day are %p", (smallCogsADay, kept) => {
    expect(sparePlacesKeptFree({ smallCogsADay })).toBe(kept);
  });
});
