// Fixture Stations for the Sushi Station page's tests: the Sample Save, with
// its Board filled when a test needs the planner's worst case (a full Board,
// the Board a Run leaves). Made-up Tiers, no account values.
import { parseSushiStation } from "@/parsers/sushi-station";
import type { SushiStationData } from "@/types/sushi-station";
import sampleSave from "../../../../../../../docs/game-data/sample-save.json";

/** The Sample Save's Station with every one of its 100 Slots holding a Tier 30-41 sushi. */
export const fullBoardStation = (): SushiStationData => {
  const sushi = JSON.parse(sampleSave.data.Sushi) as number[][];
  let seed = 7;
  const random = () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
    return seed / 2 ** 31;
  };
  for (let p = 0; p < 100; p++) {
    sushi[0]![p] = 30 + Math.floor(random() * 12);
  }
  const station = parseSushiStation({
    ...sampleSave,
    data: { ...sampleSave.data, Sushi: JSON.stringify(sushi) },
  });
  if (station === null) {
    throw new Error("the Sample Save has no Sushi Station");
  }
  return station;
};
