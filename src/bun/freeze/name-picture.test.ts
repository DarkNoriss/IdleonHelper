// The name of a character, compared by its picture (#461): the built backend
// on Frames that show made-up names, black but for the name's own place and
// what says that it is there. The names are put together from single letters
// of the game's own. Needs the published backend (`bun run build:backend`);
// skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../game/test-backend";

describe.skipIf(!hasBackend())("a name on saved Frames", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(async () => {
    await backend.stop();
  });

  const frame = (name: string) =>
    join(import.meta.dir, "frames", `${name}.png`);
  const keep = async (on: string): Promise<string | null> => {
    const { result } = await backend.send("keepName", { frame: frame(on) });
    return (result as { name: string | null }).name;
  };
  const compare = async (
    name: string | null,
    place: "bar" | "panel",
    on: string
  ): Promise<string> => {
    const { result } = await backend.send("compareName", {
      name,
      place,
      frame: frame(on),
    });
    return (result as { seen: string }).seen;
  };

  // The second differs from the first in its last letter only; the third is
  // how both of them start; the fourth reaches over the panel's lines.
  const NAMES = ["meteor", "meteos", "meteo", "long-name"];

  for (const kept of NAMES) {
    test(`${kept} is the same only where it stands itself, in the bar and on the panel`, async () => {
      const name = await keep(`bar-${kept}`);
      for (const shown of NAMES) {
        const seen = kept === shown ? "same" : "other";
        expect({
          shown,
          bar: await compare(name, "bar", `bar-${shown}`),
          panel: await compare(name, "panel", `panel-${shown}`),
        }).toEqual({ shown, bar: seen, panel: seen });
      }
    });
  }

  test("without a bar there is no name to keep, and none to compare", async () => {
    const name = await keep("bar-meteor");
    for (const on of ["loading", "main-menu", "panel-meteor"]) {
      expect({ on, name: await keep(on) }).toEqual({ on, name: null });
      expect(await compare(name, "bar", on)).toBe("none");
    }
  });

  test("with nobody picked there is no panel", async () => {
    const name = await keep("bar-meteor");
    for (const on of ["main-menu", "loading", "bar-meteor"]) {
      expect(await compare(name, "panel", on)).toBe("none");
    }
  });

  test("without a kept name it only says whether the place is there", async () => {
    expect(await compare(null, "bar", "bar-meteor")).toBe("other");
    expect(await compare(null, "bar", "panel-meteor")).toBe("none");
    for (const name of NAMES) {
      expect(await compare(null, "panel", `panel-${name}`)).toBe("other");
    }
    for (const on of ["main-menu", "loading", "bar-meteor"]) {
      expect(await compare(null, "panel", on)).toBe("none");
    }
  });

  test("a refusal does not repeat the picture", async () => {
    const name = (await keep("bar-meteor"))!;
    for (const args of [
      { name: name.slice(0, -4), place: "bar" },
      { name, place: "menu" },
    ]) {
      const { error } = await backend.send("compareName", args);
      expect(error?.code).toBe("bad-request");
      expect(error?.message).not.toContain(args.name);
    }
  });
});
