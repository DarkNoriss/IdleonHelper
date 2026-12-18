import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { logger } from "../utils/logger";
import {
  devLogFilePath,
  startLogFileSink,
  stopLogFileSink,
} from "./log-file-sink";

describe("devLogFilePath", () => {
  it("uses runtime.devLogDir when the build config carries it", () => {
    expect(
      devLogFilePath({ devLogDir: "D:/repo/logs" }, "C:/userData")
    ).toEqual({
      filePath: path.join("D:/repo/logs", "idleon-helper.log"),
      fallback: false,
    });
  });

  it("falls back to userData logs/ when devLogDir does not arrive", () => {
    const expected = {
      filePath: path.join("C:/userData", "logs", "idleon-helper.log"),
      fallback: true,
    };
    expect(devLogFilePath(undefined, "C:/userData")).toEqual(expected);
    expect(devLogFilePath({}, "C:/userData")).toEqual(expected);
    expect(devLogFilePath({ devLogDir: "" }, "C:/userData")).toEqual(expected);
    expect(devLogFilePath({ devLogDir: 42 }, "C:/userData")).toEqual(expected);
  });
});

describe("startLogFileSink", () => {
  let root: string;
  let filePath: string;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "idleon-log-"));
    // The logs folder does not exist yet in a fresh checkout.
    filePath = path.join(root, "logs", "idleon-helper.log");
  });

  afterEach(() => {
    stopLogFileSink();
    rmSync(root, { recursive: true, force: true });
  });

  const lines = (): string[] =>
    readFileSync(filePath, "utf8").split("\n").filter(Boolean);

  it("truncates the previous run's file and writes each entry as it is logged", () => {
    startLogFileSink(filePath);
    stopLogFileSink();
    writeFileSync(filePath, "stale line from the last run\n");

    startLogFileSink(filePath);
    expect(readFileSync(filePath, "utf8")).not.toContain("stale line");

    logger.warn("first sink line");
    // No flush and no await: the line is on disk as soon as it is logged,
    // so a hard exit right after keeps it.
    expect(lines().at(-1)).toMatch(
      /^\[\d{4}-\d\d-\d\dT[\d:.]+Z\] \[WARN\] \[global\] first sink line$/
    );
  });

  it("stops writing after stopLogFileSink", () => {
    startLogFileSink(filePath);
    logger.log("before stop");
    stopLogFileSink();
    logger.log("after stop");

    const content = readFileSync(filePath, "utf8");
    expect(content).toContain("before stop");
    expect(content).not.toContain("after stop");
  });
});
