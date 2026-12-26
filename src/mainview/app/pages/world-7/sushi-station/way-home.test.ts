import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { QueueItem, SushiLeft } from "@/types/scripts";
import { SUSHI_SCRIPT_ID } from "./auto-item";
import { wayHomeOffer } from "./way-home";
import { WayHomeView } from "./way-home-view";

const LEFT: SushiLeft = {
  on: ["Shimmerfin Grove"],
  home: "The Glowing Underbelly",
  auto: "on",
};

const item = (...args: unknown[]): QueueItem =>
  ({ itemId: "item-1", scriptId: SUSHI_SCRIPT_ID, args }) as QueueItem;

const html = (queue: QueueItem[], left: SushiLeft | null) =>
  renderToStaticMarkup(
    createElement(WayHomeView, {
      offer: wayHomeOffer(queue, left),
      homeButton: "HOME BUTTON",
      error: null,
      onStopAtHome: () => {},
    })
  );

describe("the way home on the page", () => {
  it("is not there while the character is home and Auto is off", () => {
    expect(wayHomeOffer([], null)).toBeNull();
    expect(wayHomeOffer([item("merge")], null)).toBeNull();
    expect(html([], null)).toBe("");
  });

  it("is a button and where the character was left, once one is", () => {
    expect(wayHomeOffer([], LEFT)).toEqual({ kind: "home", left: LEFT });
    expect(html([], LEFT)).toContain("HOME BUTTON");
    expect(html([], LEFT)).toContain(
      "the character was left on Shimmerfin Grove: its own map is The Glowing Underbelly, and AUTO was on"
    );
    // While its Run ends, the record is gone already.
    expect(wayHomeOffer([item("home")], null)).toEqual({
      kind: "home",
      left: null,
    });
  });

  it("is the stop at home while Auto is in the Queue, whatever the record says", () => {
    for (const left of [null, LEFT]) {
      expect(wayHomeOffer([item("auto", {})], left)).toEqual({
        kind: "stop",
        itemId: "item-1",
        isStopping: false,
      });
    }
    expect(html([item("auto", {})], LEFT)).toContain("stop at home");
  });

  it("cannot be pressed twice", () => {
    expect(html([item("last")], null)).toMatch(/disabled="".*stopping at home/);
  });
});
