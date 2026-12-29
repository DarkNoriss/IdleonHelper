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

describe("the page's Scripts (ADR 0119)", () => {
  it("are Cook, Organize and Upgrade, and nothing else", () => {
    const html = renderToStaticMarkup(
      createElement(ScriptButtons, { settings: SUSHI_DEFAULTS })
    );
    const labels = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map(
      ([, inner]) => inner!.replace(/<[^>]+>/g, " ").trim()
    );
    expect(labels).toHaveLength(3);
    expect(labels[0]).toContain("cook");
    expect(labels[1]).toContain("organize");
    expect(labels[2]).toContain("upgrade");
  });

  // Upgrade picks its own buys: a development run must be asked for.
  it("Upgrade, which spends, is not a development default", () => {
    const { children } = ScriptButtons({ settings: SUSHI_DEFAULTS }).props as {
      children: ReactElement<{ label: string; isDevDefault?: boolean }>[];
    };
    const upgrade = children.find(({ props }) => props.label === "upgrade");
    expect(upgrade!.props.isDevDefault).toBe(false);
  });
});
