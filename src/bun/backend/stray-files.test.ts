// A scratch file under src or scripts passes every other check, as nothing
// runs it: one that started a test backend once came in that way (#595).

import { expect, test } from "bun:test";
import { join } from "node:path";
import { Glob } from "bun";

const ROOT = join(import.meta.dir, "../../..");

test("no scratch file is left under src or scripts", async () => {
  const stray: string[] = [];
  for await (const file of new Glob("{src,scripts}/**/*").scan({
    cwd: ROOT,
    dot: true,
  })) {
    if (/[\\/](tmp[-.]|scratch)[^\\/]*$/i.test(file)) {
      stray.push(file.replaceAll("\\", "/"));
    }
  }
  expect(stray).toEqual([]);
});
