// The "prismatic" tab, rendered for a Save with made-up numbers.
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseAlchemy } from "@/parsers/alchemy";
import { PrismaticBubbles } from "./prismatic-bubbles";

const list = (length: number, values: Record<number, unknown> = {}) =>
  Array.from({ length }, (_, i) => values[i] ?? 0);

const LEVELS = [list(35, { 33: 7 }), list(35), list(35), list(35, { 9: 5 })];

/** The text of the tab, one space between its parts. */
const text = (data: Record<string, unknown>): string =>
  renderToStaticMarkup(
    createElement(PrismaticBubbles, {
      alchemy: parseAlchemy({ data, companion: { l: [] } }),
      showDone: true,
      onShowDoneChange: () => {},
    })
  )
    .replaceAll(/<[^>]*>/g, " ")
    .replaceAll(/\s+/g, " ");

const OPTIONS = list(400, { 383: 1234.5, 384: "_33,c17," });

describe("the prismatic tab", () => {
  it("shows fragments, how far the order is, and each Bubble's state", () => {
    const shown = text({ CauldronInfo: LEVELS, OptLacc: OPTIONS });
    expect(shown).toContain(`fragments: ${(1234).toLocaleString()}`);
    expect(shown).toContain("progress: 1/25");
    expect(shown).toContain("1 Laaarrrryyyy kazam 5 next");
    expect(shown).toContain("2 Diamond Chef kazam 0 done");
    expect(shown).toContain("3 Codfrey Rulz Ok kazam 0 needs-unlock");
  });

  it("names Royal Riches, not a filler", () => {
    expect(text({ CauldronInfo: LEVELS, OptLacc: OPTIONS })).toContain(
      "Royal Riches power 7 done"
    );
  });

  it("shows a multiplier over 4 as at least that while a source is unknown", () => {
    expect(text({ OptLacc: OPTIONS, Arcane: list(63, { 45: 230 }) })).toContain(
      "multiplier: ≥4.30x"
    );
  });

  it("says unknown, not locked and not 0, for what the Save lacks", () => {
    const shown = text({ OptLacc: undefined, CauldronInfo: LEVELS });
    expect(shown).toContain("fragments: unknown");
    expect(shown).toContain("progress: unknown");
    expect(shown).toContain("1 Laaarrrryyyy kazam 5 unknown");
    expect(text({ OptLacc: OPTIONS })).toContain(
      "1 Laaarrrryyyy kazam — unknown"
    );
  });

  it("asks for a Save without one", () => {
    expect(text({})).toContain("paste save");
  });
});
