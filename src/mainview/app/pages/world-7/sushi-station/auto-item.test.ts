import { describe, expect, it } from "bun:test";
import { isAutoItem, isMode } from "./auto-item";

describe("isMode", () => {
  it("tells a Sushi Script item's mode from its first arg", () => {
    expect(isMode("auto")(["auto", {}])).toBe(true);
    expect(isMode("auto")(["merge", {}])).toBe(false);
  });
});

describe("isAutoItem", () => {
  it("is Auto's also while it stops at home", () => {
    expect(isAutoItem(["auto", {}])).toBe(true);
    expect(isAutoItem(["last"])).toBe(true);
    expect(isAutoItem(["home"])).toBe(false);
    expect(isAutoItem(["merge", {}])).toBe(false);
  });
});
