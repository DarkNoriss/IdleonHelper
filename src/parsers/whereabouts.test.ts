import { describe, expect, it } from "bun:test";
import sampleSave from "../../docs/game-data/sample-save.json";
import { parseWhereabouts } from "./whereabouts";

const save = (data: Record<string, unknown> = {}) => ({
  ...sampleSave,
  data: { ...sampleSave.data, ...data },
});

describe("where the active character is", () => {
  it("is its own CurrentMap", () => {
    expect(parseWhereabouts(save())?.currentMap).toBe(300);
    expect(parseWhereabouts(save({ CurrentMap_2: 315 }))?.currentMap).toBe(315);
  });

  it("is not made up when the Save lacks it", () => {
    expect(
      parseWhereabouts(save({ CurrentMap_2: undefined }))?.currentMap
    ).toBe(null);
  });
});

describe("the kills a portal still needs", () => {
  it("are read of the active character and of every one", () => {
    const whereabouts = parseWhereabouts(save())!;
    expect(whereabouts.killsLeft).toHaveLength(327);
    expect(whereabouts.killsLeft[310]![0]).toBeLessThan(0);
    expect(whereabouts.killsLeftOfAll).toHaveLength(11);
    // The last character has not opened World 7 yet.
    expect(whereabouts.killsLeftOfAll[10]![250]).toEqual([1, 0]);
  });

  it("are needed: without the active character's there is no answer", () => {
    expect(parseWhereabouts(save({ KLA_2: undefined }))).toBeNull();
    expect(parseWhereabouts(save({ KLA_2: "not a list" }))).toBeNull();
    expect(parseWhereabouts(save({ KLA_5: "" }))?.killsLeftOfAll).toHaveLength(
      10
    );
  });
});

describe("what else opens a map or forbids a teleport", () => {
  it("is closed or absent when the Save says nothing", () => {
    expect(parseWhereabouts(save())).toMatchObject({
      oasisOpen: false,
      riftOpen: false,
      carriesTeleportBane: false,
    });
  });

  it("is read from the options, the quests and the inventory", () => {
    const OptLacc = Array.from({ length: 700 }, (_, i) => (i === 266 ? 1 : 0));
    expect(
      parseWhereabouts(
        save({
          OptLacc,
          QuestComplete_2: JSON.stringify({ Rift_Ripper1: 1 }),
          InventoryOrder_2: ["Blank", "Quest105"],
        })
      )
    ).toMatchObject({
      oasisOpen: true,
      riftOpen: true,
      carriesTeleportBane: true,
    });
  });

  it("a form is on while its buff is, for the active character only", () => {
    const buff = (id: number) => [{ "0": id, "1": 500, "2": 900, length: 3 }];
    const isInForm = (data: Record<string, unknown>) =>
      parseWhereabouts(save(data))?.isInForm;
    expect(isInForm({})).toBe(false);
    expect(isInForm({ BuffsActive_2: buff(94) })).toBe(false);
    expect(isInForm({ BuffsActive_2: buff(420) })).toBe(true);
    expect(isInForm({ BuffsActive_2: buff(585) })).toBe(true);
    expect(isInForm({ BuffsActive_3: buff(585) })).toBe(false);
  });

  it("another character's inventory does not count", () => {
    expect(
      parseWhereabouts(save({ InventoryOrder_3: ["Quest105"] }))
        ?.carriesTeleportBane
    ).toBe(false);
  });
});
describe("the maps that something else than a portal opens", () => {
  const open = (data: Record<string, unknown>) => {
    const { petParkOpen, owlPerchOpen, equinoxOpen, holeOpen } =
      parseWhereabouts(save(data))!;
    return { petParkOpen, owlPerchOpen, equinoxOpen, holeOpen };
  };

  it("are closed when the Save says nothing", () => {
    expect(
      open({ Lv0_0: [1], OptLacc: [], Dream: [], Holes: undefined })
    ).toEqual({
      petParkOpen: false,
      owlPerchOpen: false,
      equinoxOpen: false,
      holeOpen: false,
    });
  });

  it("are read from the first character, the options, Dream and Holes", () => {
    expect(open({ Lv0_0: [16] }).petParkOpen).toBe(false);
    expect(open({ Lv0_0: [17] }).petParkOpen).toBe(true);
    expect(
      open({ OptLacc: Array.from({ length: 300 }, (_, i) => +(i === 265)) })
        .owlPerchOpen
    ).toBe(true);
    expect(open({ Dream: [0, 0, 1] }).equinoxOpen).toBe(true);
    expect(open({ Holes: JSON.stringify([[], [0]]) }).holeOpen).toBe(false);
    expect(open({ Holes: JSON.stringify([[], [1]]) }).holeOpen).toBe(true);
  });
});
