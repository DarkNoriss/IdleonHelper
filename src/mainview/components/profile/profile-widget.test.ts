import { expect, mock, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

let status = "idle";
mock.module("../../providers/auth-provider", () => ({
  reopenConsentUrl: () => {},
  signInWithGoogle: async () => {},
}));
mock.module("../../store/connection", () => ({
  useConnectionStore: (pick: (state: unknown) => unknown) =>
    pick({ status, displayName: null, lastUpdated: null, lastError: null }),
}));
mock.module("./profile-menu", () => ({ ProfileMenu: () => null }));
const { ProfileWidget } = await import("./profile-widget");

test("the sign-in button is there while the shared sign-in is asked for", () => {
  status = "restoring";
  const html = renderToStaticMarkup(createElement(ProfileWidget));
  expect(html).toContain("sign in</span>");
  expect(html).toContain("click to sign in now");
});
