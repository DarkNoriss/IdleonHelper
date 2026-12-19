import { describe, expect, it } from "bun:test";
import type { QueueItem } from "@/types/scripts";
import { autoItemsToUpdate, isMode } from "./auto-item";

const item = (args: unknown[], itemId = "a"): QueueItem => ({
  itemId,
  scriptId: "world7.sushiStation.sushi",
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
        [item(["auto", { priority: "auto" }]), item(["merge", {}], "m")],
        { priority: "push-tier" }
      )
    ).toEqual(["a"]);
  });

  it("names nothing when Auto already has these settings, or is not queued", () => {
    expect(
      autoItemsToUpdate([item(["auto", { priority: "auto" }])], {
        priority: "auto",
      })
    ).toEqual([]);
    expect(autoItemsToUpdate([item(["merge", {}])], {})).toEqual([]);
  });
});

describe("isMode", () => {
  it("tells a Sushi Script item's mode from its first arg", () => {
    expect(isMode("auto")(["auto", {}])).toBe(true);
    expect(isMode("auto")(["merge", {}])).toBe(false);
  });
});
