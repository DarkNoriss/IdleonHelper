import { describe, expect, it } from "bun:test";
import { OBSERVATION_MAPS } from "./maps";
import { OBSERVATIONS } from "./tables";

describe("the maps the Observations are on", () => {
  it("are all known, two of them without a point on the world map", () => {
    const maps = OBSERVATIONS.map(({ map }) => OBSERVATION_MAPS.get(map));
    expect(maps).not.toContain(undefined);
    const byPortal = OBSERVATIONS.flatMap(({ map }, o) =>
      OBSERVATION_MAPS.get(map)?.point === null ? [o] : []
    );
    expect(byPortal).toEqual([13, 17]);
  });

  // Clicked in the game for #366: the teleport went to the right map.
  it("have their point where it was clicked on screen", () => {
    expect(OBSERVATION_MAPS.get(311)).toEqual({
      name: "Coralcave Outskirts",
      world: 7,
      point: { x: 450, y: 122 },
      portalFrom: null,
    });
    expect(OBSERVATION_MAPS.get(163)).toMatchObject({
      world: 4,
      point: { x: 701, y: 154 },
    });
  });
});
