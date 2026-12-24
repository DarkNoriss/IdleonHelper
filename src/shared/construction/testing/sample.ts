import { parseConstructionSave } from "@/parsers/construction-save";
import type { ConstructionSave } from "@/types/construction-save";
import sampleSave from "../../../../docs/game-data/sample-save.json";

/** 6 levels of the gem shop's Flaggy rate, which the Sample Save leaves out:
 *  with them its Flaggy rate is the one the game filled its Flags at. */
export const GEM_SHOP = {
  GemItemsPurchased: JSON.stringify(
    Array.from({ length: 200 }, (_, i) => (i === 118 ? 6 : 0))
  ),
};

/** The Sample Save's Construction, with keys of its `data` replaced. */
export const sampleConstruction = (
  data: Record<string, unknown> = {}
): ConstructionSave => {
  const construction = parseConstructionSave({
    ...sampleSave,
    data: { ...sampleSave.data, ...data },
  });
  if (construction === null) {
    throw new Error("no Construction in the Save");
  }
  return construction;
};

/** One Cog as the Save has it: its name in `CogO`, its numbers in `CogM`,
 *  where the parser passes over the name. */
export type SavedCog = { name: string } & Record<string, unknown>;

/** A made-up account that owns only these Cogs, by their place. No gem shop. */
export const withCogs = (
  cogs: Record<number, SavedCog>,
  data: Record<string, unknown> = {}
): ConstructionSave =>
  sampleConstruction({
    GemItemsPurchased: JSON.stringify(Array.from({ length: 200 }, () => 0)),
    CogO: JSON.stringify(
      Array.from({ length: 252 }, (_, place) => cogs[place]?.name ?? "Blank")
    ),
    CogM: JSON.stringify(cogs),
    ...data,
  });
