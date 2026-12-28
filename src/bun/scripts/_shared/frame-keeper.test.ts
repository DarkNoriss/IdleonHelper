import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { frameKeeper } from "./frame-keeper";

test("a Run keeps five Frames at most, in its own folder", async () => {
  const dir = mkdtempSync(join(tmpdir(), "minehead-frames-"));
  try {
    const saved: string[] = [];
    const game = {
      look: async (_: unknown, options?: { saveFrameTo?: string }) => {
        const file = options!.saveFrameTo!;
        writeFileSync(file, "");
        saved.push(file);
        return [];
      },
    } as never;
    const keep = frameKeeper(
      game,
      () => dir,
      () => {},
      "minehead"
    );
    for (let i = 0; i < 8; i++) {
      await keep(i % 2 === 0 ? "hit-off" : "tile-unread");
    }
    expect(new Set(saved).size).toBe(5);
    expect(saved.every((file) => dirname(file) === dir)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
