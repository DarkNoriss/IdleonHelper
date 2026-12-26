// The dashboard's Due list, rendered for a state of the main process (#674).
import { describe, expect, it } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { DueEntry, DueListState } from "@/shared/due-list";
import { DueBlock, DueBlockView, EntryRow } from "./due-block";

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;

const entry = (given: Partial<DueEntry>): DueEntry => ({
  id: "flags",
  kind: "short",
  step: "construction",
  name: "Flags",
  page: "world3/construction",
  spends: "nothing at all",
  state: "not due",
  isByRun: false,
  why: ["the Flags still fill"],
  next: null,
  ...given,
});
const ready = (
  entries: DueEntry[],
  given: Partial<Extract<DueListState, { kind: "ready" }>> = {}
): DueListState => ({
  kind: "ready",
  entries,
  receivedAt: NOW - 120_000,
  isKeptSave: false,
  isUpdating: false,
  ...given,
});
const render = (state: DueListState | null) =>
  renderToStaticMarkup(
    createElement(DueBlockView, { state, now: NOW, open: () => {} })
  );

describe("the Due list on the dashboard", () => {
  it("says of each entry its state, why, what it may spend and what comes next", () => {
    const html = render(
      ready([
        entry({
          next: { at: NOW + 2 * HOUR, what: "a Cog slot opens", atMost: true },
        }),
        entry({ id: "sushi", kind: "step", name: "Sushi", state: "due" }),
      ])
    );
    expect(html).toContain('data-due-entry="flags"');
    expect(html).toContain('data-due="not due"');
    expect(html).toContain("the Flags still fill");
    expect(html).toContain("may spend: nothing at all");
    expect(html).toContain("next: in at most 2 h 0 min, a Cog slot opens");
    expect(html.indexOf("whenever due")).toBeLessThan(html.indexOf("Flags"));
    expect(html.indexOf("once a Game day")).toBeLessThan(html.indexOf("Sushi"));
    expect(html).toContain('data-due="due"');
    expect(html).toContain("by the Save of 2m ago");
  });

  it("says that a next time is not known", () => {
    expect(render(ready([entry({ next: "unknown" })]))).toContain(
      "next: not known"
    );
  });

  it("says that an answer is still to come", () => {
    for (const [state, words] of [
      [null, "Looking at the Save"],
      [{ kind: "reading" }, "Looking at the Save"],
      [{ kind: "noSave" }, "there is none yet"],
      [{ kind: "failed" }, "could not be worked out"],
    ] as const) {
      const html = render(state);
      expect(html).toContain("data-due-pending");
      expect(html).toContain(words);
    }
    const updating = render(ready([], { isUpdating: true, isKeptSave: true }));
    expect(updating).toContain("updating");
    expect(updating).toContain("kept from before");
    expect(render(ready([]))).not.toContain("updating");
  });

  it("opens the entry's page, which is its only button", () => {
    const html = renderToStaticMarkup(
      createElement(DueBlock, { state: ready([entry({})]), open: () => {} })
    );
    expect(html.match(/<button/g)).toHaveLength(1);

    const opened: string[] = [];
    const { props } = EntryRow({
      entry: entry({}),
      now: NOW,
      open: (page) => opened.push(page),
    }) as ReactElement<{
      children: ReactElement<{ onClick: () => void }>;
    }>;
    props.children.props.onClick();
    expect(opened).toEqual(["world3/construction"]);
  });
});
