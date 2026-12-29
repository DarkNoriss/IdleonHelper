// The Sample Save's Station and the Cook Script's next steps on it, shared by the
// next-steps test files (split so the gate's parallel workers share the
// planning, ADR 0043). Each run plans a Burst, so a run is planned once per
// file for every test that asks it with the same edit and settings.
import { parseSushiStation } from "@/parsers/sushi-station";
import type { SushiSettings } from "@/types/scripts";
import sampleSave from "../../../../docs/game-data/sample-save.json";
import { type NextStep, type NextSteps, nextSteps } from "../next-steps";

export type Sushi = (number | string)[][];

/** The Sample Save's station with its `Sushi` document changed. */
export const station = (edit: (sushi: Sushi) => void = () => {}) => {
  const sushi = JSON.parse(sampleSave.data.Sushi) as Sushi;
  edit(sushi);
  return parseSushiStation({
    ...sampleSave,
    data: { ...sampleSave.data, Sushi: JSON.stringify(sushi) },
  })!;
};

const unedited: (sushi: Sushi) => void = () => {};
const runs = new Map<(sushi: Sushi) => void, Map<string, NextSteps>>();

/**
 * The Cook Script's next steps on the Sample Save, `edit` made to its `Sushi`, shared by
 * every test that asks it with the same edit (the same function) and settings.
 */
export const run = (
  settings: SushiSettings = {},
  edit: (sushi: Sushi) => void = unedited
) => {
  const bySettings = runs.get(edit) ?? new Map<string, NextSteps>();
  runs.set(edit, bySettings);
  const key = JSON.stringify(settings);
  const hit =
    bySettings.get(key) ?? nextSteps({ station: station(edit), settings });
  bySettings.set(key, hit);
  return hit;
};

/** Heat of the East Wind not owned (`Sushi[2][29]`): no Fill hold, the Cook tier is c*. */
export const noWind = (sushi: Sushi) => {
  sushi[2]![29] = 0;
};

export const step = (steps: readonly NextStep[], kind: NextStep["kind"]) =>
  steps.find((s) => s.kind === kind);

export const kinds = (steps: readonly NextStep[]) => steps.map((s) => s.kind);
