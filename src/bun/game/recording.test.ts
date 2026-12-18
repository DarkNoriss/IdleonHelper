import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRecording, RECORDING_MANIFEST } from "./recording";

const folderWith = (manifest: unknown): string => {
  const dir = mkdtempSync(join(tmpdir(), "recording-"));
  writeFileSync(join(dir, RECORDING_MANIFEST), JSON.stringify(manifest));
  return dir;
};

describe("loadRecording", () => {
  test("reads a Recording folder and resolves Frame paths against it", async () => {
    const dir = folderWith({
      version: 1,
      steps: [
        { frame: "frames/000.png", looks: [], input: { op: "key", key: 1 } },
        { looks: [] },
      ],
    });

    const recording = await loadRecording(dir);

    expect(recording.steps[0]?.frame).toBe(join(dir, "frames/000.png"));
    expect(recording.steps[0]?.input).toEqual({ op: "key", key: 1 });
    expect(recording.steps[1]?.frame).toBeUndefined();
  });

  test("rejects a manifest of another version or shape, naming the file", async () => {
    const other = folderWith({ version: 2, steps: [] });
    const broken = folderWith({ version: 1, steps: [{ input: null }] });

    await expect(loadRecording(other)).rejects.toThrow(/version 2/);
    await expect(loadRecording(broken)).rejects.toThrow(
      /recording\.json.*step 0/
    );
  });
});
