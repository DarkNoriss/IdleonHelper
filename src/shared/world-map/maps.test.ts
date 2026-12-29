import { describe, expect, test } from "bun:test";
import { GAME_MAPS, mapOfReadName, PORTALS_TO, worldOf } from "./maps";

const read = (name: string) => name.replaceAll(" ", "");

describe("the map a read name is of", () => {
  test("is each map's own, with or without a point", () => {
    for (const [map, { name }] of GAME_MAPS) {
      expect(mapOfReadName(read(name))).toBe(map);
    }
  });

  test("is still one map with any one letter unread (#797)", () => {
    for (const [map, { name }] of GAME_MAPS) {
      const full = read(name);
      for (let i = 0; i < full.length; i++) {
        expect(mapOfReadName(`${full.slice(0, i)}?${full.slice(i + 1)}`)).toBe(
          map
        );
      }
    }
  });

  test("is none for two unread letters or a name no map has", () => {
    expect(mapOfReadName("Shi??erfinGrove")).toBeNull();
    expect(mapOfReadName("ShimmerfinGrov")).toBeNull();
    expect(mapOfReadName("")).toBeNull();
  });
});

describe("the portals that lead to a map", () => {
  test("come from a map of its own world", () => {
    for (const [map, portals] of PORTALS_TO) {
      expect(GAME_MAPS.has(map)).toBe(true);
      for (const [from] of portals) {
        expect(worldOf(from)).toBe(worldOf(map));
      }
    }
  });
});
