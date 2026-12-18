import { describe, expect, it } from "bun:test";
import { errorMessage } from "./error-message";

describe("errorMessage", () => {
  it("reads the message of an Error", () => {
    expect(errorMessage(new Error("socket closed"))).toBe("socket closed");
  });

  it("stringifies anything that is not an Error", () => {
    expect(errorMessage("plain text")).toBe("plain text");
    expect(errorMessage(42)).toBe("42");
    expect(errorMessage(undefined)).toBe("undefined");
  });

  it("uses the fallback for non-Errors when one is given", () => {
    expect(errorMessage("oops", "sign-in failed")).toBe("sign-in failed");
    expect(errorMessage(new Error("timeout"), "sign-in failed")).toBe(
      "timeout"
    );
  });
});
