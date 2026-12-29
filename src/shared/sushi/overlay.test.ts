import { describe, expect, it } from "bun:test";
import { CLOUD_WRITE_INTERVAL_MS } from "../save-lag";
import { createUpgradeOverlay } from "./overlay";

const COMBO_METER = 39;
const MIN = 60_000;

const saveAt = (receivedAt: number, comboMeter: number) => ({
  levels: Array.from({ length: 46 }, (_, id) =>
    id === COMBO_METER ? comboMeter : 0
  ),
  receivedAt,
});

describe("upgrade overlay", () => {
  it("lays a confirmed purchase over a Save that does not show it yet", () => {
    const overlay = createUpgradeOverlay();
    overlay.record(COMBO_METER, 1, 10 * MIN);
    expect(overlay.levels(saveAt(12 * MIN, 0))[COMBO_METER]).toBe(1);
    expect(overlay.size()).toBe(1);
  });

  it("drops the entry once a Save shows the change", () => {
    const overlay = createUpgradeOverlay();
    overlay.record(COMBO_METER, 1, 10 * MIN);
    expect(overlay.levels(saveAt(11 * MIN, 1))[COMBO_METER]).toBe(1);
    expect(overlay.size()).toBe(0);
  });

  it("a Save received more than one cloud-write interval later that still disagrees wins, with one log line", () => {
    expect(CLOUD_WRITE_INTERVAL_MS).toBe(5 * MIN);
    const overlay = createUpgradeOverlay();
    const lines: string[] = [];
    overlay.record(COMBO_METER, 1, 10 * MIN);
    // Within the interval the overlay holds.
    expect(overlay.levels(saveAt(15 * MIN, 0))[COMBO_METER]).toBe(1);
    const levels = overlay.levels(saveAt(16 * MIN, 0), (_, msg) =>
      lines.push(msg)
    );
    expect(levels[COMBO_METER]).toBe(0);
    expect(overlay.size()).toBe(0);
    expect(lines).toEqual([
      "Save wins — Combo Meter Lv 1 was confirmed on screen, but a Save received 6 min later still shows Lv 0",
    ]);
  });
});

it("tells when the last purchase was, also once it is not laid over", () => {
  const overlay = createUpgradeOverlay();
  expect(overlay.lastAt()).toBe(0);
  overlay.record(3, 7, 50);
  overlay.clear();
  expect(overlay.lastAt()).toBe(50);
});
