import { describe, expect, it } from "bun:test";
import type { QueueItem } from "@/types/scripts";
import { autoItemsToUpdate } from "./auto-item";

const SUSHI = "world7.sushiStation.sushi";

const item = (args: unknown[], itemId = "a"): QueueItem => ({
  itemId,
  scriptId: SUSHI,
  scriptName: "Sushi Station",
  args,
  enqueuedAt: 0,
  nextRunAt: 0,
  recurring: false,
  status: "queued",
});

describe("autoItemsToUpdate", () => {
  it("names Auto's item when its args hold other settings", () => {
    expect(
      autoItemsToUpdate(
        SUSHI,
        [item(["auto", { priority: "auto" }]), item(["merge", {}], "m")],
        { priority: "push-tier" }
      )
    ).toEqual(["a"]);
  });

  it("names nothing when Auto already has these settings, or is not queued", () => {
    expect(
      autoItemsToUpdate(SUSHI, [item(["auto", { priority: "auto" }])], {
        priority: "auto",
      })
    ).toEqual([]);
    expect(autoItemsToUpdate(SUSHI, [item(["merge", {}])], {})).toEqual([]);
  });

  it("leaves another Script's Auto item alone", () => {
    const other = {
      ...item(["auto", { priority: "auto" }]),
      scriptId: "world3.construction",
    };
    expect(autoItemsToUpdate(SUSHI, [other], {})).toEqual([]);
  });
});
