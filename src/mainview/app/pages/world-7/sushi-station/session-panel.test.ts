import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseSushiStation } from "@/parsers/sushi-station";
import type { SessionInfo } from "@/shared/sessions";
import type { CycleSummary } from "@/shared/sushi/cycle-summary";
import { SUSHI_AUTO_DEFAULTS } from "@/store/ui-prefs";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { Advisor } from "./advisor";
import type { AutoSessionView } from "./session-panel";
import { at, cycle, threeCycles } from "./testing/session-fixtures";

const station = parseSushiStation(sampleSave);

const info = (id: string, summaries: readonly CycleSummary[]): SessionInfo => ({
  id,
  start: summaries[0]!.start,
  end: summaries.at(-1)!.end,
  cycles: summaries.length,
});

/** The page with an Auto session view; `live` names the session Auto runs. */
const render = (session: AutoSessionView) =>
  renderToStaticMarkup(
    createElement(Advisor, {
      doublers: { ranking: null, pending: true },
      station,
      saveAgeMs: 60_000,
      settings: SUSHI_AUTO_DEFAULTS,
      onSettings: () => {},
      session,
    })
  );

const view = (
  summaries: readonly CycleSummary[],
  live: { running: boolean } | null,
  now = at(11, 10)
): AutoSessionView => ({
  sessions: [info("s-1", summaries)],
  selectedId: "s-1",
  summaries,
  live:
    live === null
      ? null
      : { id: "s-1", running: live.running, summaries, liveCycle: null },
  now,
  onSelect: () => {},
});

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

describe("the Auto session view", () => {
  it("shows one line when Auto has not run yet", () => {
    const html = render({
      sessions: [],
      selectedId: null,
      summaries: [],
      live: null,
      now: at(10, 0),
      onSelect: () => {},
    });
    expect(text(html)).toContain("Auto has not run yet");
    expect(html).not.toContain('data-session-strip="');
  });

  it("shows a live session: the strip, tiles, chart, milestones, Cycles and picker", () => {
    const html = render(view(threeCycles(), { running: false }));
    const page = text(html);
    expect(html).toContain('data-session-strip="info"');
    expect(page).toContain("Cycle 3 done");
    expect(page).toContain(
      "next Cycle at 11:30 (in 20 min) — fuel for the next Cook"
    );
    // Tiles.
    expect(page).toContain("running 0d:01h:03m");
    expect(page).toContain("Tier 40 -> 41");
    expect(page).toContain("Combo 692 -> 900");
    expect(page).toContain("x8.11 -> x8.70");
    expect(page).toContain("Knowledge levels 3");
    expect(page).toContain("upgrades bought 2");
    // The chart: a point per Cycle and the milestone markers.
    expect(html.match(/data-cycle-point="/g)).toHaveLength(3);
    expect(html).toContain('data-marker="tier"');
    expect(html).toContain('data-marker="combo"');
    expect(html).toContain('data-marker="purchase"');
    // Milestones newest first.
    expect(page.indexOf("Knowledge T60 +2")).toBeLessThan(
      page.indexOf("new Tier 41")
    );
    // The Cycles table is collapsed, one row per Cycle.
    expect(html).toContain("<details");
    expect(html).not.toMatch(/<details[^>]*\bopen/);
    expect(html.match(/data-cycle-row="/g)).toHaveLength(3);
    // The picker marks the live session.
    expect(page).toContain("live");
  });

  it("says a Cycle is running while Auto plays one", () => {
    expect(text(render(view(threeCycles(), { running: true })))).toContain(
      "Cycle 4 running"
    );
  });

  it("shows a past session without the strip", () => {
    const html = render(view(threeCycles(), null));
    expect(html).not.toContain('data-session-strip="');
    expect(text(html)).toContain("Combo 692 -> 900");
    expect(text(html)).not.toContain(" live");
  });

  it("shows a Record hold on the strip with the Cycle's held Slots", () => {
    const page = text(
      render(
        view(
          [
            cycle({
              hold: {
                kind: "record",
                holding: true,
                filled: 54,
                owned: 70,
                plannedCombo: 2610,
                record: 692,
              },
            }),
          ],
          { running: false },
          at(10, 5)
        )
      )
    );
    expect(page).toContain(
      "Record hold: 54 of 70 Slots, holding for a Combo record, planned 2,610 vs best 692"
    );
  });

  it("shows a failed Cycle", () => {
    const html = render(
      view(
        [
          cycle({
            result: "failed",
            nextCycleAt: at(10, 7),
            nextCycleWhy: "a failed Cycle tries again in 5 min",
          }),
        ],
        { running: false },
        at(10, 2)
      )
    );
    expect(html).toContain('data-session-strip="error"');
    expect(text(html)).toContain("Cycle 1 failed");
    expect(text(html)).toContain("retry at 10:07 (in 5 min)");
  });

  it("shows a Frozen-Frame back-off", () => {
    const html = render(
      view(
        [cycle({ result: "frozen", nextCycleAt: at(10, 4) })],
        { running: false },
        at(10, 2)
      )
    );
    expect(html).toContain('data-session-strip="warn"');
    expect(text(html)).toContain(
      "Frozen Frames, no input sent: backing off until 10:04 (in 2 min)"
    );
  });
});
