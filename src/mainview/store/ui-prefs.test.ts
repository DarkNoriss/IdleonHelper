// What an older version kept does not keep the store from loading.
import { expect, test } from "bun:test";

test("the switches of the Research Auto that is gone are read past, and the rest is kept", async () => {
  const kept = new Map([
    [
      "ui-prefs-storage",
      JSON.stringify({
        state: {
          researchAuto: { buy: false, lenses: true },
          cards: { slot: "3" },
        },
        version: 0,
      }),
    ],
  ]);
  const own = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => void kept.set(key, value),
        removeItem: (key: string) => void kept.delete(key),
      },
    },
  });
  try {
    const path = "./ui-prefs?run=old-research";
    const { useUiPrefsStore }: typeof import("./ui-prefs") = await import(path);
    const state = useUiPrefsStore.getState();
    expect(state.cards.slot).toBe("3");
    expect(state.candy.duration).toBe("1h");
    state.setCards({ slot: "4" });
    expect(useUiPrefsStore.getState().cards.slot).toBe("4");
  } finally {
    if (own) {
      Object.defineProperty(globalThis, "window", own);
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
  }
});
