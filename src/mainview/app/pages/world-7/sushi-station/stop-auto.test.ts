import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { QueueItem } from "@/types/scripts";
import { SUSHI_SCRIPT_ID } from "./auto-item";
import { stopOffer } from "./stop-auto";
import { StopAutoView } from "./stop-auto-view";

const item = (...args: unknown[]): QueueItem =>
  ({ itemId: "item-1", scriptId: SUSHI_SCRIPT_ID, args }) as QueueItem;

const html = (queue: QueueItem[]) =>
  renderToStaticMarkup(
    createElement(StopAutoView, {
      offer: stopOffer(queue),
      error: null,
      onStop: () => {},
    })
  );

describe("the stop of Auto on the page", () => {
  it("is not there while Auto is off, also with a one-use mode in the Queue", () => {
    expect(html([])).toBe("");
    expect(html([item("merge")])).toBe("");
  });

  it("is there while Auto is in the Queue", () => {
    expect(stopOffer([item("merge"), item("auto", {})])).toEqual({
      itemId: "item-1",
      isStopping: false,
    });
    expect(html([item("auto", {})])).toContain("stop after this Cycle");
  });

  it("cannot be pressed twice", () => {
    expect(html([item("last")])).toMatch(
      /disabled="".*stopping after this Cycle/
    );
  });
});
