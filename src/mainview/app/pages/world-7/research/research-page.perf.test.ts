// The Research page paints at once and its thread stays free while the Save is
// read (ADR 0014), timed: `bun run test:perf` runs it, not the gate (ADR
// 0043). research-page.test.ts checks the same without a clock.
import { afterAll, describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { createGlanceReader } from "./glance-off-thread";
import { ResearchPage } from "./research-page";

/** The Sample Save, padded to 5 MB: a real Save holds far more than Research. */
const rawJson = JSON.stringify({
  ...sampleSave,
  data: { ...sampleSave.data, Padding: Array(1_000_000).fill(1234) },
});
const reader = createGlanceReader();
afterAll(() => reader.dispose());

describe("the Research page, timed", () => {
  it("paints within 50 ms while the Save is still being read", () => {
    const start = performance.now();
    renderToStaticMarkup(
      createElement(ResearchPage, { rawJson, seen: null, tripButton: null })
    );
    expect(performance.now() - start).toBeLessThan(50);
  });

  it("never holds the thread for 50 ms while the Save is read", async () => {
    await reader.ask(rawJson); // the worker is up
    let last = performance.now();
    let longest = 0;
    const tick = setInterval(() => {
      const now = performance.now();
      longest = Math.max(longest, now - last);
      last = now;
    }, 5);
    await reader.ask(rawJson);
    clearInterval(tick);
    expect(longest).toBeLessThan(50);
  });
});
