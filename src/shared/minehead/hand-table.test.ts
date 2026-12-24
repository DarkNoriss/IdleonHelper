import { describe, expect, it } from "bun:test";
import { handTable } from "./hand-table";
import { kitWith, LIVE } from "./testing/kits";

describe("the table for playing by hand", () => {
  const table = handTable(LIVE, 500);

  it("has a row for each number of lives and a column for the HP left", () => {
    expect(table.rows.map(({ lives }) => lives)).toEqual([5, 4, 3, 2, 1]);
    expect(table.hpLeft).toEqual([1, 0.75, 0.5, 0.25, 0.1]);
    for (const { cells } of table.rows) {
      expect(cells).toHaveLength(5);
    }
  });

  it("attacks no later the less HP is left", () => {
    for (const { cells } of table.rows) {
      expect(cells.at(-1)!.attackAfter).toBeLessThanOrEqual(
        cells[0]!.attackAfter
      );
    }
    const nearly = handTable(LIVE, 5);
    expect(nearly.rows[0]!.cells.at(-1)!.attackAfter).toBe(1);
  });

  it("marks Golden Tiles only where there are some", () => {
    const none = handTable(kitWith({ numbas: 6, gridExpansion: 3 }), 60);
    const marks = none.rows.flatMap(({ cells }) =>
      cells.map(({ goldenFirst }) => goldenFirst)
    );
    expect(marks).not.toContain(true);
    expect(none.block).toBeNull();
    expect(none.button).toBeNull();
  });

  it("says what to do with a Block and with the button, when there are any", () => {
    expect(typeof table.block).toBe("boolean");
    expect(["never", "always", "lastLife"]).toContain(table.button!);
  });

  it("is the same for the same game", () => {
    expect(handTable(LIVE, 500)).toEqual(table);
  });
});
