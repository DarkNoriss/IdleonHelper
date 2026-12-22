// The page with Auto's Live Cycle (#278), on fixture Live Cycles.

import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseSushiStation } from "@/parsers/sushi-station";
import type { LiveCycle, LiveStepState } from "@/shared/sushi/live-cycle";
import {
  type NextStep,
  type NextStepKind,
  nextSteps,
} from "@/shared/sushi/next-steps";
import { SUSHI_AUTO_DEFAULTS } from "@/store/ui-prefs";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { Advisor } from "./advisor";
import type { AutoSessionView } from "./session-panel";
import { at, threeCycles } from "./testing/session-fixtures";

const station = parseSushiStation(sampleSave)!;
const plan = nextSteps({ station, settings: SUSHI_AUTO_DEFAULTS });
const NOW = at(11, 10);

const step = (kind: NextStepKind, decision: string): NextStep => ({
  kind,
  decision,
  reason: `${kind} reason`,
  youDoThis: false,
  sources: ["board read"],
});

const planned = (
  states: Partial<Record<NextStepKind, LiveStepState>>
): LiveCycle["steps"] =>
  (
    [
      step("cook-tier", "set the fuel bar to Cook tier 30"),
      step("cook", "Cook Tier 30 into 6 empty Slots"),
      step("burst", "Burst on the full Board"),
      step("park", "park the Board"),
      step("knowledge", "Open the Knowledge tab"),
      step("sleep", "sleep 45 s"),
    ] as const
  ).map((s) => ({ ...s, state: states[s.kind] ?? "next" }));

const live = (over: Partial<LiveCycle>): LiveCycle => ({
  sessionId: "s-1",
  cycle: 4,
  startedAt: NOW - 95_000,
  phase: "running",
  steps: planned({ "cook-tier": "done", cook: "now" }),
  now: {
    text: "cook — 2 Cooks of Tier 30, read: r0c1 T30, r0c2 T30",
    warn: false,
  },
  counters: {
    cooks: 2,
    merges: 0,
    filled: 58,
    owned: 61,
    fuelAt: null,
  },
  end: null,
  ...over,
});

/** Stands in for the mode buttons: the `upgrade` buy list's length. */
const Buys = ({ buys }: { buys: readonly unknown[] }) =>
  createElement("span", { "data-buys": buys.length });

const render = (state: LiveCycle | null, inQueue = true) => {
  const summaries = threeCycles();
  const session: AutoSessionView = {
    sessions: [
      {
        id: "s-1",
        start: summaries[0]!.start,
        end: summaries.at(-1)!.end,
        cycles: 3,
      },
    ],
    selectedId: "s-1",
    summaries,
    live: inQueue
      ? {
          id: "s-1",
          running: state?.phase === "running",
          summaries,
          liveCycle: state,
        }
      : null,
    now: NOW,
    onSelect: () => {},
  };
  return renderToStaticMarkup(
    createElement(Advisor, {
      station,
      plan,
      doublers: { ranking: null, pending: true },
      saveAgeMs: 60_000,
      settings: SUSHI_AUTO_DEFAULTS,
      onSettings: () => {},
      session,
      buttons: Buys,
    })
  );
};

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

describe("the plan panel with Auto's Live Cycle", () => {
  it("running a Fill hold that waits for fuel: the Cook step now, the Slots and the fuel wait", () => {
    const html = render(
      live({
        counters: {
          cooks: 2,
          merges: 0,
          filled: 58,
          owned: 61,
          fuelAt: NOW + 25_000,
        },
      })
    );
    const page = text(html);
    expect(page).toContain("what Auto is doing");
    expect(page).toContain("screen, Cycle 4");
    expect(page).not.toContain("what Auto would do next");
    expect(page).toContain("0 doublers available");
    expect(html).toContain('data-step-state="now"');
    expect(
      html.match(
        /data-step-state="now"[^>]*>[\s\S]*?Cook Tier 30 into 6 empty Slots/
      )
    ).not.toBeNull();
    expect(page).toContain("now: cook — 2 Cooks of Tier 30");
    expect(page).toContain(
      "Cooks 2 · Merges 0 · Slots 58 of 61 · next Cook's fuel in 25 s"
    );
    // The strip: the now step, the time in, the Slots and the fuel.
    expect(html).toContain('data-session-strip="hold"');
    expect(page).toContain("Cycle 4 Cook Tier 30 into 6 empty Slots");
    expect(page).toContain(
      "Cook Tier 30 into 6 empty Slots — 1 min 35 s in — Slots 58 of 61, next Cook's fuel in 25 s"
    );
  });

  it("running a Burst: the marker on the Burst, the Merges counted", () => {
    const html = render(
      live({
        steps: planned({ "cook-tier": "done", cook: "done", burst: "now" }),
        now: {
          text: "plan — 3 Merges: +120 Progress from Wind lifts",
          warn: false,
        },
        counters: { cooks: 6, merges: 14, filled: 50, owned: 61, fuelAt: null },
      })
    );
    const page = text(html);
    expect(
      html.match(/data-step-state="now"[^>]*>[\s\S]*?Burst on the full Board/)
    ).not.toBeNull();
    expect(html.match(/data-step-state="done"/g)).toHaveLength(2);
    expect(page).toContain("Cooks 6 · Merges 14 · Slots 50 of 61");
    expect(page).not.toContain("next Cook's fuel");
    expect(html).toContain('data-session-strip="info"');
    expect(page).toContain("Burst on the full Board — 1 min 35 s in");
  });

  it("between Cycles: the steps the last Cycle ended with, labelled with its number", () => {
    const html = render(
      live({
        phase: "between",
        steps: planned({
          "cook-tier": "done",
          cook: "done",
          burst: "done",
          park: "done",
          knowledge: "skipped",
          sleep: "skipped",
        }),
        end: {
          at: NOW - 10_000,
          steps: [
            step("cook", "Cook Tier 30 into 3 empty Slots"),
            step("sleep", "sleep 40 s"),
          ],
          nextCycleAt: NOW + 40_000,
          why: "fuel for the next Cook",
        },
      })
    );
    const page = text(html);
    expect(page).toContain("what Auto does next Cycle");
    expect(page).toContain("screen, Cycle 4 end");
    expect(page).toContain("Cook Tier 30 into 3 empty Slots");
    expect(page).not.toContain("Cook Tier 30 into 6 empty Slots");
    expect(html).not.toContain('data-step-state="now"');
    // The strip as today, from the summaries.
    expect(page).not.toContain("Cycle 4 running");
  });

  it("failed: where it ended, step and reason", () => {
    const html = render(
      live({
        phase: "failed",
        steps: planned({
          "cook-tier": "done",
          cook: "done",
          burst: "now",
          park: "skipped",
        }),
        now: {
          text: "stop — the game took none of the last 3 drags",
          warn: true,
        },
        end: {
          at: NOW,
          steps: null,
          nextCycleAt: NOW + 300_000,
          why: "the Cycle failed, so it is tried again in 5 min",
        },
      })
    );
    const page = text(html);
    expect(html).toContain('data-live-phase="failed"');
    expect(page).toContain(
      'Cycle 4 failed at "Burst on the full Board" — the Cycle failed, so it is tried again in 5 min'
    );
    expect(page).toContain(
      "now: stop — the game took none of the last 3 drags"
    );
    expect(html).toContain('data-step-state="skipped"');
  });

  it("frozen: where it ended and why", () => {
    const page = text(
      render(
        live({
          phase: "frozen",
          steps: planned({ "cook-tier": "done", cook: "now" }),
          end: {
            at: NOW,
            steps: null,
            nextCycleAt: NOW + 120_000,
            why: "the Board did not change; no input sent, tried again in 2 min",
          },
        })
      )
    );
    expect(page).toContain(
      'Cycle 4 ended on Frozen Frames at "Cook Tier 30 into 6 empty Slots" — the Board did not change'
    );
  });

  it("before Auto's first read: says what it is doing", () => {
    const page = text(render(live({ steps: [], now: null })));
    expect(page).toContain("Auto is opening the station and reading the Board");
    expect(page).toContain(
      "opening the station and reading the Board — 1 min 35 s in"
    );
  });

  it("without Auto in the Queue: the Save plan exactly as today", () => {
    const withState = render(live({}), false);
    const without = renderToStaticMarkup(
      createElement(Advisor, {
        station,
        plan,
        doublers: { ranking: null, pending: true },
        saveAgeMs: 60_000,
        settings: SUSHI_AUTO_DEFAULTS,
        onSettings: () => {},
        session: {
          sessions: [],
          selectedId: null,
          summaries: [],
          live: null,
          now: NOW,
          onSelect: () => {},
        },
      })
    );
    const page = text(withState);
    expect(page).toContain("what Auto would do next");
    expect(page).toContain("as of the Save, 1m ago");
    expect(page).not.toContain("what Auto is doing");
    // The upgrade buy list stays the Save plan's either way.
    const buys = plan.picks.flatMap((p) => p.buys).length;
    expect(buys).toBeGreaterThan(0);
    expect(withState).toContain(`data-buys="${buys}"`);
    expect(render(live({}))).toContain(`data-buys="${buys}"`);
    expect(without).toContain("what Auto would do next");
  });
});
