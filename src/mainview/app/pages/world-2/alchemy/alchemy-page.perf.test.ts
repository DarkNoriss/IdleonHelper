// The Alchemy page paints at once and its thread stays free while the day is
// planned (ADR 0014), timed: `bun run test:perf` runs it, not the gate (ADR
// 0043). alchemy-page.test.ts checks the same without a clock.
import { afterAll, describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseAlchemy } from "@/parsers/alchemy";
import { ALCHEMY_DEFAULTS } from "@/shared/alchemy/settings";
import { longestHold, steadyHold } from "@/shared/testing/steady-hold";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { AlchemyPage, AlchemyView, type RowKey } from "./alchemy-page";
import { readDay } from "./day-glance";
import { createDayReader } from "./day-off-thread";

const alchemy = parseAlchemy(sampleSave)!;
const job = { alchemy, settings: ALCHEMY_DEFAULTS };
const PAGE = { ...job, onSettings: () => {} };

const reader = createDayReader();
afterAll(() => reader.dispose());

const timed = (work: () => unknown): number => {
  const start = performance.now();
  work();
  return performance.now() - start;
};

describe("the Alchemy page, timed", () => {
  it("paints within 50 ms while the day is still being planned", () => {
    expect(
      timed(() => renderToStaticMarkup(createElement(AlchemyPage, PAGE)))
    ).toBeLessThan(50);
  });

  it("renders each open row with the plan within 50 ms", () => {
    const state = { kind: "ready", day: readDay(job), older: false } as const;
    const rows: RowKey[] = [
      "posts",
      "coins",
      "prisma",
      "particles",
      "cauldrons",
      "liquids",
      "vials",
      "normal",
      "attempts",
    ];
    for (const opened of rows) {
      expect(
        timed(() =>
          renderToStaticMarkup(
            createElement(AlchemyView, { ...PAGE, state, opened })
          )
        )
      ).toBeLessThan(50);
    }
  });

  it("never holds the thread for 50 ms while the day is planned", async () => {
    await reader.ask(job); // the worker is up
    expect(
      await steadyHold("the day planned", 50, () =>
        longestHold(() => reader.ask(job))
      )
    ).toBeLessThan(50);
  });
});
