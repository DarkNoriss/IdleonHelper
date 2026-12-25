// The dock's row while nothing runs: every waiting item with its ×, and
// "queue is empty" only when it is (#480).

import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { QueueItem } from "@/types/scripts";
import { WaitingItems } from "./waiting-items";

const item = (scriptName: string): QueueItem => ({
  itemId: scriptName,
  scriptId: "general.candy.run",
  scriptName,
  args: [],
  enqueuedAt: 1,
  nextRunAt: 1,
  recurring: false,
  status: "queued",
});

const shown = (...names: string[]) =>
  renderToStaticMarkup(
    createElement(WaitingItems, { items: names.map(item), onRemove: () => {} })
  );

describe("waiting items", () => {
  test("lists every item with a × of its own", () => {
    const html = shown("Candy", "Compass", "Grimoire", "Tesseract", "Bubbles");
    for (const name of [
      "Candy",
      "Compass",
      "Grimoire",
      "Tesseract",
      "Bubbles",
    ]) {
      expect(html).toContain(`aria-label="remove ${name}"`);
    }
    expect(html).not.toContain("queue is empty");
  });

  test("says of an Auto that came back what it waits for", () => {
    const html = (waitsForSave?: true) =>
      renderToStaticMarkup(
        createElement(WaitingItems, {
          items: [{ ...item("Research"), waitsForSave }],
          onRemove: () => {},
        })
      );
    expect(html(true)).toContain("waits for a new Save");
    expect(html()).not.toContain("waits for a new Save");
  });

  test("says that the queue is empty only when it is", () => {
    expect(shown()).toContain("queue is empty");
  });
});
