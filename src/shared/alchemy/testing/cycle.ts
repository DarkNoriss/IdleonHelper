import { type AlchemyCycleSummary, nothingSpent } from "../cycle-summary";

/** An Alchemy Cycle that raised one Bubble, all of it made up. */
export const sampleCycle = (
  start: number,
  edit: Partial<AlchemyCycleSummary> = {}
): AlchemyCycleSummary => ({
  start,
  end: start + 90_000,
  ended: "done",
  why: null,
  cause: "newDay",
  parts: [
    {
      part: "particles",
      kind: "done",
      why: "none are left today",
      rose: [{ name: "Roid Ragin", bubble: 0, from: 100, to: 150 }],
    },
    { part: "vials", kind: "nothingDue", why: "no Vial is found", rose: [] },
  ],
  spent: {
    ...nothingSpent(),
    particles: 2000,
    liquids: [300, 0, 0, 0],
    materials: { Copper: 500 },
  },
  particleUpgrades: { before: 12, left: 0 },
  day: start,
  ...edit,
});
