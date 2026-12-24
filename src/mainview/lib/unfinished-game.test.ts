// What the page, the Queue dock and the dashboard say of an unfinished
// Minehead game (#568).
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { UnfinishedBlock } from "@/app/pages/unfinished-block";
import { PageTop } from "@/app/pages/world-7/minehead/page-top";
import type { UnfinishedMineheadGame } from "@/types/scripts";
import { standsText } from "./unfinished-game";

const PLAYED = { hp: 6049.4, lives: 3, turn: 4, seenAt: 1, byApp: true };
/** Another Script saw it, and looked no closer. */
const ONLY_SEEN = {
  hp: null,
  lives: null,
  turn: null,
  seenAt: 1,
  byApp: false,
};

const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const page = (game: UnfinishedMineheadGame | null) =>
  renderToStaticMarkup(
    createElement(PageTop, { game, finish: (look) => `[${look} finish]` })
  );
const dashboard = (game: UnfinishedMineheadGame | null) =>
  renderToStaticMarkup(
    createElement(UnfinishedBlock, { game, open: () => {} })
  );

describe("an unfinished Minehead game", () => {
  it("stands on the page with its Turn, HP, lives and finish", () => {
    const text = textOf(page(PLAYED));
    expect(text).toContain("Turn 4, 6,049 HP and 3 lives left");
    expect(text).toEndWith("[main finish]");
    expect(textOf(page(ONLY_SEEN))).toContain("not read yet");
  });

  it("can be finished from the page's title, known to the app or not", () => {
    for (const game of [null, ONLY_SEEN, PLAYED]) {
      expect(textOf(page(game))).toContain("minehead [secondary finish]");
    }
  });

  it("is not on the page nor the dashboard while none is known", () => {
    expect(textOf(page(null))).not.toContain("stands:");
    expect(textOf(page(null))).not.toContain("[main finish]");
    expect(dashboard(null)).toBe("");
  });

  it("stands on the dashboard, and leads to the page", () => {
    expect(textOf(dashboard(PLAYED))).toContain(
      "minehead 6,049 HP and 3 lives left, blocks every other script"
    );
    expect(textOf(dashboard(ONLY_SEEN))).toContain(
      "minehead blocks every other script"
    );
  });

  it("is one line in the Queue dock", () => {
    expect(standsText({ ...PLAYED, lives: 1 })).toBe(
      "An unfinished Minehead game stands, 6,049 HP and 1 life left: it blocks every other script. Finish it on the Minehead page."
    );
    expect(standsText(ONLY_SEEN)).toStartWith(
      "An unfinished Minehead game stands: it blocks"
    );
  });
});
