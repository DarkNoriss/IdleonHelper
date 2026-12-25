import { BUBBLES } from "../bubbles";

const PLACES = 140;

/** Levels by `flatIndex`, for a test that names only the Bubbles found. */
export const levelsOf = (
  found: Readonly<Record<string, number | null>>
): (number | null)[] => {
  const levels: (number | null)[] = Array.from({ length: PLACES }, () => 0);
  for (const [name, level] of Object.entries(found)) {
    levels[placeOf(name)] = level;
  }
  return levels;
};

export const placeOf = (name: string): number => {
  const bubble = BUBBLES.find((one) => one.name === name);
  if (!bubble) {
    throw new Error(`no Bubble ${name}`);
  }
  return bubble.flatIndex;
};
