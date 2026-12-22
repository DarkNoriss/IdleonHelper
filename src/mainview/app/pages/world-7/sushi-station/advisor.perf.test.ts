// The Advisor paints at once while its plan is coming (#205, ADR 0014), timed.
// A wall-clock bound, so `bun run test:perf` runs it, not the gate (ADR 0043);
// advisor.test.ts checks that the render plans nothing.
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SUSHI_AUTO_DEFAULTS } from "@/store/ui-prefs";
import { Advisor } from "./advisor";
import { fullBoardStation } from "./testing/station-fixtures";

describe("the Advisor page, timed", () => {
  // #205: the page planned in its render, over a second on a full Board,
  // so the window stayed black until the plan was done.
  it("paints a full Board within 150 ms while the plan is still coming", () => {
    const station = fullBoardStation();
    const start = performance.now();
    const html = renderToStaticMarkup(
      createElement(Advisor, {
        station,
        plan: null,
        planning: true,
        doublers: { ranking: null, pending: true },
        saveAgeMs: 3 * 60_000,
        settings: { ...SUSHI_AUTO_DEFAULTS },
        onSettings: () => {},
      })
    );
    expect(performance.now() - start).toBeLessThan(150);
    expect(html).toContain("planning Auto");
  });
});
