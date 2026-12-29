import { describe, expect, it } from "bun:test";
import { parseWhereabouts } from "@/parsers/whereabouts";
import type { Whereabouts } from "@/types/whereabouts";
import sampleSave from "../../../docs/game-data/sample-save.json";
import { GAME_MAPS } from "./maps";
import { canReach, noTeleportReason, reachableMaps } from "./reach";

/** The known account: every world and its own way open. */
const TRAVEL = parseWhereabouts(sampleSave)!;
const NOTHING_ELSE: Whereabouts = {
  ...TRAVEL,
  petParkOpen: false,
  owlPerchOpen: false,
  oasisOpen: false,
  equinoxOpen: false,
  riftOpen: false,
  holeOpen: false,
};
const closed = (map: number, portal: number): Whereabouts => ({
  ...NOTHING_ELSE,
  killsLeft: NOTHING_ELSE.killsLeft.map((portals, m) =>
    m === map ? Object.assign([...portals], { [portal]: 5 }) : portals
  ),
});

describe("which maps the world map can send the character to", () => {
  it("maps of every world behind their portals, not only Research's", () => {
    expect(canReach(TRAVEL, 205)).toBe(true);
    expect(canReach(closed(204, 0), 205)).toBe(false);
    expect(canReach(TRAVEL, 113)).toBe(true);
    expect(canReach(closed(112, 0), 113)).toBe(false);
  });

  it("never a map without a point", () => {
    for (const [map, { point }] of GAME_MAPS) {
      if (point === null) {
        expect(canReach(TRAVEL, map)).toBe(false);
      }
    }
  });

  it("those that something else opens, each by its own word", () => {
    for (const [map, opened] of [
      [41, "petParkOpen"],
      [42, "owlPerchOpen"],
      [73, "oasisOpen"],
      [120, "equinoxOpen"],
      [166, "riftOpen"],
    ] as const) {
      expect(canReach(NOTHING_ELSE, map)).toBe(false);
      expect(canReach({ ...NOTHING_ELSE, [opened]: true }, map)).toBe(true);
    }
  });

  it("The Hole by its portal or by its own word", () => {
    expect(canReach(NOTHING_ELSE, 216)).toBe(true);
    expect(canReach(closed(203, 1), 216)).toBe(false);
    expect(canReach({ ...closed(203, 1), holeOpen: true }, 216)).toBe(true);
  });

  it("Ploppy Sewers once Rats Nest is open", () => {
    expect(canReach(TRAVEL, 8)).toBe(true);
    expect(canReach(closed(8, 0), 15)).toBe(false);
    expect(canReach(closed(8, 0), 8)).toBe(false);
  });

  it("lists them all, towns first in each world", () => {
    const maps = reachableMaps(TRAVEL);
    expect(maps).toContain(0);
    expect(maps).toContain(300);
    expect(maps.every((map) => GAME_MAPS.get(map)!.point !== null)).toBe(true);
    expect(reachableMaps(closed(0, 0)).every((map) => map < 50)).toBe(true);
  });
});

describe("a character that must not teleport", () => {
  it("is one with the bane or in its form", () => {
    expect(noTeleportReason(TRAVEL)).toBeNull();
    expect(noTeleportReason({ ...TRAVEL, carriesTeleportBane: true })).toBe(
      "teleport-bane"
    );
    expect(noTeleportReason({ ...TRAVEL, isInForm: true })).toBe("in-form");
  });
});
