import { expect, test } from "bun:test";
import { viewDevPort, viewDevUrl } from "./view-dev-port";

test("with the env var not set, or empty, the port is 5173", () => {
  expect(viewDevPort({})).toBe(5173);
  expect(viewDevPort({ IDLEON_HELPER_VIEW_PORT: "" })).toBe(5173);
  expect(viewDevPort({ IDLEON_HELPER_VIEW_PORT: "  " })).toBe(5173);
});

test("a port in the env var is the port", () => {
  expect(viewDevPort({ IDLEON_HELPER_VIEW_PORT: "5180" })).toBe(5180);
  expect(viewDevPort({ IDLEON_HELPER_VIEW_PORT: " 1024 " })).toBe(1024);
  expect(viewDevPort({ IDLEON_HELPER_VIEW_PORT: "65535" })).toBe(65_535);
});

test.each(["abc", "5180x", "51.8", "-1", "0", "80", "1023", "65536", "1e4"])(
  "%p is no port: the start stops and says so",
  (value) => {
    expect(() => viewDevPort({ IDLEON_HELPER_VIEW_PORT: value })).toThrow(
      `IDLEON_HELPER_VIEW_PORT is "${value}": it must be a port from 1024 to 65535`
    );
  }
);

test("the dev server's address is localhost on that port", () => {
  expect(viewDevUrl(5180)).toBe("http://localhost:5180");
});
