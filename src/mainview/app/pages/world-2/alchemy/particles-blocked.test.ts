// The reason on the dashboard's Alchemy tile, worked out off the page's thread
// (ADR 0014), without a clock (ADR 0043).
import { afterAll, afterEach, describe, expect, it, spyOn } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseAlchemy } from "@/parsers/alchemy";
import { DEFAULT_BUBBLE_WISHES } from "@/shared/alchemy/bubble-order";
import * as rulesModule from "@/shared/alchemy/particle-upgrades";
import { useUiPrefsStore } from "@/store/ui-prefs";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import {
  createBlockedReader,
  readBlocked,
} from "./particles-blocked-off-thread";
import { blockedJobOf, useParticlesBlocked } from "./use-particles-blocked";

const list = (length: number, set: Record<number, unknown> = {}): unknown[] =>
  Object.assign(
    Array.from({ length }, () => 0),
    set
  );

/** The Sample Save with 12 Particle upgrades left, one Bubble far past 1e9 and
 *  no particles, all made up. */
const alchemy = parseAlchemy({
  ...sampleSave,
  data: {
    ...sampleSave.data,
    OptLacc: list(701, { 135: 12 }),
    Atoms: list(15, { 4: 5 }),
    Divinity: list(40, { 39: 0 }),
    CauldronInfo: list(11, {
      0: list(35, { 1: 3000 }),
      1: list(35),
      2: list(35),
      3: list(35),
      4: list(87),
      6: [1e6, 1e6, 1e6, 1e6],
    }),
  },
})!;
const wishes = DEFAULT_BUBBLE_WISHES;
const job = { stock: rulesModule.particleStockOf(alchemy), wishes };

const reader = createBlockedReader();
afterAll(() => reader.dispose());

let spy: { mockRestore: () => void } | undefined;
afterEach(() => {
  spy?.mockRestore();
  spy = undefined;
});

const Probe = () =>
  createElement("p", null, String(useParticlesBlocked(alchemy)));

describe("why no Particle upgrade can be used", () => {
  it("is not known at the first paint, and the render works nothing out", () => {
    const rules = spyOn(rulesModule, "particlesBlockedBy");
    spy = rules;
    expect(renderToStaticMarkup(createElement(Probe))).toBe("<p>unknown</p>");
    expect(rules).not.toHaveBeenCalled();
  });

  it("goes by the count the tile shows, not by that of the Save", () => {
    const settings = useUiPrefsStore.getState().alchemyAuto;
    const none = { ...alchemy, particleUpgradesLeft: 0 };
    expect(readBlocked(blockedJobOf(none, 0, settings))).toBeNull();
    expect(readBlocked(blockedJobOf(none, 12, settings))).toBe(
      "tooFewParticles"
    );
    expect(readBlocked(blockedJobOf(alchemy, 0, settings))).toBeNull();
  });

  it("comes from the worker, with nothing worked out here", async () => {
    expect(readBlocked(job)).toBe("tooFewParticles");
    await reader.ask(job); // the worker is up
    const rules = spyOn(rulesModule, "particlesBlockedBy");
    spy = rules;
    expect(await reader.ask(job)).toBe("tooFewParticles");
    expect(rules).not.toHaveBeenCalled();
  });
});
