import { describe, expect, it } from "bun:test";
import { isMode } from "./auto-item";

describe("isMode", () => {
  it("tells a Sushi Script item's mode from its first arg", () => {
    expect(isMode("auto")(["auto", {}])).toBe(true);
    expect(isMode("auto")(["merge", {}])).toBe(false);
  });
});
