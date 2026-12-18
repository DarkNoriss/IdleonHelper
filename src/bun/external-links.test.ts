import { describe, expect, it } from "bun:test";
import { externalUrlToOpen } from "./external-links";

describe("externalUrlToOpen", () => {
  it("opens http and https links", () => {
    expect(externalUrlToOpen("https://www.google.com/device")).toBe(
      "https://www.google.com/device"
    );
    expect(externalUrlToOpen("http://example.com/a?b=c")).toBe(
      "http://example.com/a?b=c"
    );
  });

  it("reads the url from Electrobun's new-window-open detail object", () => {
    expect(
      externalUrlToOpen({ url: "https://example.com", isCmdClick: false })
    ).toBe("https://example.com");
  });

  it("does not open file:, javascript: or other schemes", () => {
    expect(
      externalUrlToOpen("file:///C:/Windows/System32/calc.exe")
    ).toBeNull();
    expect(externalUrlToOpen("javascript:alert(1)")).toBeNull();
    expect(externalUrlToOpen("ms-settings:privacy")).toBeNull();
    expect(externalUrlToOpen("views://mainview/index.html")).toBeNull();
    expect(externalUrlToOpen("mailto:someone@example.com")).toBeNull();
    expect(externalUrlToOpen("\\\\server\\share\\evil.exe")).toBeNull();
  });

  it("does not open values that are not urls", () => {
    expect(externalUrlToOpen("not a url")).toBeNull();
    expect(externalUrlToOpen("")).toBeNull();
    expect(externalUrlToOpen({ url: "" })).toBeNull();
  });
});
