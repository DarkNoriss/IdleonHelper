// What the Sushi Station page can start (ADR 0119).

import { describe, expect, it, mock } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SUSHI_DEFAULTS } from "@/store/ui-prefs";

// The bridge to the main process, which a test does not have.
class Electroview {
  static defineRPC = () => ({ addMessageListener: () => {}, request: {} });
}
mock.module("electrobun/view", () => ({ Electroview }));
const { ScriptButtons } = await import("./script-buttons");

describe("the page's Scripts (ADR 0119, 0120)", () => {
  it("are Cook, Organize, Upgrade and one for each Shaker, and nothing else", () => {
    const html = renderToStaticMarkup(
      createElement(ScriptButtons, { settings: SUSHI_DEFAULTS })
    );
    const labels = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map(
      ([, inner]) => inner!.replace(/<[^>]+>/g, " ").trim()
    );
    expect(labels).toHaveLength(6);
    expect(labels[0]).toContain("cook");
    expect(labels[1]).toContain("organize");
    expect(labels[2]).toContain("upgrade");
    expect(labels[3]).toContain("use salt");
    expect(labels[4]).toContain("use pepper");
    expect(labels[5]).toContain("use saffron");
  });

  // Upgrade picks its own buys: a development run must be asked for.
  it("Upgrade, which spends, is not a development default", () => {
    const { children } = ScriptButtons({ settings: SUSHI_DEFAULTS }).props as {
      children: ReactElement<{ label: string; isDevDefault?: boolean }>[];
    };
    const upgrade = children
      .flat()
      .find(({ props }) => props.label === "upgrade");
    expect(upgrade!.props.isDevDefault).toBe(false);
  });

  it("each Shaker's button starts Spice with that Shaker, and is no development default", () => {
    type Spice = {
      scriptId?: string;
      getArgs: () => unknown[];
      argsMatch: (args: unknown[]) => boolean;
      isDevDefault?: boolean;
    };
    const { children } = ScriptButtons({ settings: SUSHI_DEFAULTS }).props as {
      children: (ReactElement<Spice> | ReactElement<Spice>[])[];
    };
    const spices = children
      .flat()
      .map(({ props }) => props)
      .filter(({ scriptId }) => scriptId === "world7.sushiStation.spice");
    expect(spices.map(({ getArgs }) => getArgs())).toEqual([
      ["salt", SUSHI_DEFAULTS],
      ["pepper", SUSHI_DEFAULTS],
      ["saffron", SUSHI_DEFAULTS],
    ]);
    for (const { isDevDefault } of spices) {
      expect(isDevDefault).toBe(false);
    }
    // A Run of one Shaker shows on its own button only.
    expect(spices.map(({ argsMatch }) => argsMatch(["pepper"]))).toEqual([
      false,
      true,
      false,
    ]);
  });
});
