// Alchemy Auto on the page (#709): what it says of itself, the switches, when
// it comes back and why, and the past Alchemy Cycles.
import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ALCHEMY_JOBS } from "@/shared/alchemy/due";
import { ALCHEMY_DEFAULTS } from "@/shared/alchemy/settings";
import { account } from "@/shared/alchemy/testing/account";
import { sampleCycle } from "@/shared/alchemy/testing/cycle";
import type { AlchemyAutoState } from "@/types/scripts";
import { AlchemyView, type RowKey } from "./alchemy-page";
import { type AutoView, NO_AUTO } from "./auto-view";
import { cycleWords } from "./auto-words";

const NOW = 1_800_000_000_000;
const STATE: AlchemyAutoState = {
  sessionId: "a",
  running: null,
  next: { at: NOW, why: "regular" },
  failure: null,
};
const on = (state: Partial<AlchemyAutoState> = {}): AutoView => ({
  ...NO_AUTO,
  isOn: true,
  state: { ...STATE, ...state },
});
const html = (auto: AutoView): string =>
  renderToStaticMarkup(
    createElement(AlchemyView, {
      alchemy: account(),
      settings: ALCHEMY_DEFAULTS,
      onSettings: () => {},
      state: { kind: "planning" },
      opened: null,
      auto,
      autoButton: createElement("button", null, "start it"),
    })
  );
const text = (markup: string): string =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
const rowOf = (auto: AutoView, row: RowKey): string =>
  text(html(auto).split(`data-row="${row}"`)[1]!.split("data-row=")[0]!);

describe("what it says", () => {
  it.each([
    [{ running: "look" }, "on: looks at the Save and plans"],
    [{ running: "vials" }, "on: now at Vial levels"],
    [{ next: null }, "on: waits for its turn in the Queue"],
    [{}, "because 4 hours went by then since it last did everything"],
    [
      { next: { at: NOW, why: "sigil" } },
      "because a Sigil has the charge for its next tier by then",
    ],
    [{ failure: "Pay 2 Win: no" }, "it tries again: Pay 2 Win: no"],
  ] as [Partial<AlchemyAutoState>, string][])("%j", (state, said) => {
    expect(text(html(on(state)))).toContain(said);
  });

  it("off, it says what a start does, beside its button", () => {
    const said = text(html(NO_AUTO));
    expect(said).toContain("start it off. Started, it does each job below");
  });
});

describe("the switches", () => {
  it("one for each job, all on at first but prisma", () => {
    expect(
      html(NO_AUTO).match(/type="checkbox"|role="checkbox"/g)
    ).toHaveLength(ALCHEMY_JOBS.length);
    expect(text(html(NO_AUTO)).match(/Alchemy Auto does this/g)).toHaveLength(
      ALCHEMY_JOBS.length - 1
    );
    expect(rowOf(NO_AUTO, "prisma")).toContain(
      "you do this: Alchemy Auto makes no Prisma bubble"
    );
  });

  it("the row of the normal upgrades has that of the bubbles job", () => {
    const off: AutoView = {
      ...NO_AUTO,
      switches: { ...NO_AUTO.switches, bubbles: false },
    };
    expect(rowOf(off, "normal")).toContain("you do this");
    expect(rowOf(off, "particles")).toContain("Alchemy Auto does this");
  });

  it("the Vial attempts stay with the player, with no switch", () => {
    expect(rowOf(NO_AUTO, "attempts")).toContain("you do this");
  });
});

describe("past Alchemy Cycles", () => {
  it("say when and why, what rose, what was spent and what is left", () => {
    const [head, ...lines] = cycleWords(sampleCycle(NOW));
    expect(head).toContain("it came because a new Game day has begun");
    expect(lines).toEqual([
      expect.stringMatching(
        /^Particle upgrades: Roid Ragin 100 to 150 \(x1\.\d+\); none are left today$/
      ),
      "Vial levels: no Vial is found",
      expect.stringContaining("spent at most"),
      "12 Particle upgrades used, 0 left",
    ]);
    expect(lines[2]).toContain("particles");
    expect(lines[2]).toContain("liquid 1");
    expect(lines[2]).toContain("Copper Ore");
  });

  it("say what broke off a Cycle before any part failed", () => {
    const words = cycleWords(
      sampleCycle(NOW, {
        ended: "failed",
        why: "Alchemy did not open",
        parts: [],
      })
    );
    expect(words[0]).toContain("a part failed");
    expect(words).toContain("Alchemy did not open");
  });

  it("are listed by Alchemy session", () => {
    const page = html({
      ...NO_AUTO,
      sessions: [
        { sessionId: "b", cycles: [sampleCycle(NOW)] },
        { sessionId: "a", cycles: [sampleCycle(NOW - 5), sampleCycle(5)] },
      ],
    });
    expect(page.match(/data-session=/g)).toHaveLength(2);
    expect(page.match(/data-cycle=/g)).toHaveLength(3);
    expect(html(NO_AUTO)).toContain("none yet");
  });
});
