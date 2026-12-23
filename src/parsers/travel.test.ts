import { describe, expect, it } from "bun:test";
import sampleSave from "../../docs/game-data/sample-save.json";
import { parseTravel } from "./travel";

const save = (data: Record<string, unknown> = {}) => ({
  ...sampleSave,
  data: { ...sampleSave.data, ...data },
});

describe("where the active character is", () => {
  it("is its own CurrentMap", () => {
    expect(parseTravel(save())?.currentMap).toBe(300);
    expect(parseTravel(save({ CurrentMap_2: 315 }))?.currentMap).toBe(315);
  });

  it("is not made up when the Save lacks it", () => {
    expect(parseTravel(save({ CurrentMap_2: undefined }))?.currentMap).toBe(
      null
    );
  });
});

describe("the kills a portal still needs", () => {
  it("are read of the active character and of every one", () => {
    const travel = parseTravel(save())!;
    expect(travel.killsLeft).toHaveLength(327);
    expect(travel.killsLeft[310]![0]).toBeLessThan(0);
    expect(travel.killsLeftOfAll).toHaveLength(11);
    // The last character has not opened World 7 yet.
    expect(travel.killsLeftOfAll[10]![250]).toEqual([1, 0]);
  });

  it("are needed: without the active character's there is no answer", () => {
    expect(parseTravel(save({ KLA_2: undefined }))).toBeNull();
    expect(parseTravel(save({ KLA_2: "not a list" }))).toBeNull();
    expect(parseTravel(save({ KLA_5: "" }))?.killsLeftOfAll).toHaveLength(10);
  });
});

describe("what else opens a map or forbids a teleport", () => {
  it("is closed or absent when the Save says nothing", () => {
    expect(parseTravel(save())).toMatchObject({
      oasisOpen: false,
      riftOpen: false,
      carriesTeleportBane: false,
    });
  });

  it("is read from the options, the quests and the inventory", () => {
    const OptLacc = Array.from({ length: 700 }, (_, i) => (i === 266 ? 1 : 0));
    expect(
      parseTravel(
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

  it("another character's inventory does not count", () => {
    expect(
      parseTravel(save({ InventoryOrder_3: ["Quest105"] }))?.carriesTeleportBane
    ).toBe(false);
  });
});
