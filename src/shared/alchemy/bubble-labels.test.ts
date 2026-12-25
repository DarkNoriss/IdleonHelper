import { expect, it } from "bun:test";
import { bubbleLabel } from "./bubble-labels";
import { BUBBLES } from "./bubbles";

it("tells every Bubble apart, and adds a cauldron only where it must", () => {
  const labels = BUBBLES.map(bubbleLabel);
  expect(new Set(labels).size).toBe(BUBBLES.length);
  expect(labels.filter((label) => label.startsWith("Essence Boost"))).toEqual([
    "Essence Boost (Power)",
    "Essence Boost (Quicc)",
    "Essence Boost (High-IQ)",
    "Essence Boost (Kazam)",
  ]);
  expect(labels).toContain("Diamond Chef");
});
