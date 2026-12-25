import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseMinehead } from "@/parsers/minehead";
import { baseDamageFromSave } from "./base-damage";

const sample = parseMinehead(
  JSON.parse(
    readFileSync(
      path.resolve(import.meta.dir, "../../../docs/game-data/sample-save.json"),
      "utf8"
    )
  )
)!;
/** The Sample Save leaves Sailing out; the account had this tier. */
const save = { ...sample, damageArtifact: 5 };

describe("base damage from the Save", () => {
  it("is what the Upgrades tab of that account showed", () => {
    // "5,870 Base DMG" on its Frame
    expect(Math.round(baseDamageFromSave(save, 0)!)).toBe(5870);
  });

  it("is not known while a part of it is not", () => {
    expect(baseDamageFromSave(save, null)).toBeNull();
    expect(baseDamageFromSave(sample, 0)).toBeNull();
    expect(baseDamageFromSave({ ...save, jellyBosses: null }, 0)).toBeNull();
  });
});
