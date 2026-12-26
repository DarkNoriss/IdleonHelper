// With which args an Auto may be started (#675, ADR 0094).
import { expect, test } from "bun:test";
import { createAutoSettings } from "./auto-settings";

const KEPT = ["auto", { letAutoBuyUpgrades: true }];

test("an Auto is started only with what the window told, never with kept args or with none", () => {
  const settings = createAutoSettings((id) => (id === "sushi" ? KEPT : null));
  expect(settings.argsToStart("sushi")).toBeNull();
  expect(settings.argsToStart("research")).toBeNull();
  // The Due list may still go by the kept ones.
  expect(settings.argsToShow("sushi")).toEqual(KEPT);
  expect(settings.argsToShow("research")).toBeNull();

  settings.came("sushi", { letAutoBuyUpgrades: false });
  const now = ["auto", { letAutoBuyUpgrades: false }];
  expect(settings.argsToStart("sushi")).toEqual(now);
  expect(settings.argsToShow("sushi")).toEqual(now);
});
