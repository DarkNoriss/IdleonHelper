// The backend child process and its stdio (ADR 0003). Requests go in on
// stdin and replies and events come out on stdout, one JSON message per
// line; stderr carries crashes and native-library noise to the logger.
// Closing stdin ends the backend.

import { join } from "node:path";
import type { FileSink, Subprocess } from "bun";
import { errorMessage } from "../../shared/error-message";
import { backendDir } from "../paths";
import { logger } from "../utils/index";

const BACKEND_EXECUTABLE = "IdleonHelperBackend.exe";
/** Without it the backend has no game. Nothing else may pass it. */
const LIVE_SWITCH = "--live";
const STARTUP_CHECK_DELAY = 100;

let backendProcess: Subprocess<"pipe", "pipe", "pipe"> | null = null;

const isRunning = (): boolean =>
  backendProcess !== null && backendProcess.exitCode === null;

/** Splits a byte stream into lines, carrying partial lines across chunks. */
const forEachLine = async (
  stream: ReadableStream<Uint8Array>,
  onLine: (line: string) => void
): Promise<void> => {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of stream) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline = buffer.indexOf("\n");
    while (newline !== -1) {
      const line = buffer.slice(0, newline).replace(/\r$/, "");
      buffer = buffer.slice(newline + 1);
      if (line) {
        onLine(line);
      }
      newline = buffer.indexOf("\n");
    }
  }
  if (buffer.trim()) {
    onLine(buffer.trim());
  }
};

export type BackendHandlers = {
  /** One protocol line the backend wrote to stdout. */
  onLine: (line: string) => void;
  onExit: (code: number | null) => void;
};

/** Starts the one backend that has the game; refuses under `bun test`. */
export const startBackend = async (handlers: BackendHandlers): Promise<void> => {
  if (process.env.NODE_ENV === "test") {
    throw new Error("The live backend does not start under bun test");
  }
  if (isRunning()) {
    return;
  }

  const execPath = join(backendDir(), BACKEND_EXECUTABLE);
  if (!(await Bun.file(execPath).exists())) {
    logger.error(
      `Executable validation failed: Backend executable not found at: ${execPath}`
    );
    throw new Error(`Backend executable not found at: ${execPath}`);
  }

  logger.log(`Starting backend process: ${execPath}`);
  let proc: Subprocess<"pipe", "pipe", "pipe">;
  try {
    proc = Bun.spawn([execPath, LIVE_SWITCH], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      env: process.env,
      windowsHide: true,
      onExit: (exited, code) => {
        logger.log(`Backend process exited with code: ${code}`);
        if (backendProcess === exited) {
          backendProcess = null;
        }
        handlers.onExit(code);
      },
    });
  } catch (error) {
    const message = errorMessage(error);
    logger.error(`Failed to spawn backend process: ${message}`);
    throw new Error(`Failed to spawn backend: ${message}`);
  }

  backendProcess = proc;
  void forEachLine(proc.stdout, handlers.onLine);
  void forEachLine(proc.stderr, (line) => logger.error(`[Backend] ${line}`));

  await Bun.sleep(STARTUP_CHECK_DELAY);
  if (proc.exitCode !== null) {
    logger.error("Backend process failed to start");
    throw new Error("Backend process failed to start");
  }
  logger.log("Backend process started");
};

/** Writes one protocol line to the backend's stdin. */
export const writeToBackend = (line: string): void => {
  if (!isRunning() || !backendProcess) {
    throw new Error("Backend is not running");
  }
  const stdin: FileSink = backendProcess.stdin;
  stdin.write(`${line}\n`);
  stdin.flush();
};

// Synchronous: it runs in the before-quit handler, right before a hard exit.
export const stopBackend = (): void => {
  if (!isRunning()) {
    return;
  }

  logger.log("Stopping backend process");
  try {
    // A closed stdin ends the backend; the kill covers a hung one.
    void backendProcess?.stdin.end();
    backendProcess?.kill();
    logger.log("Backend process stopped");
  } catch (error) {
    logger.error(`Failed to stop backend: ${errorMessage(error)}`);
  } finally {
    backendProcess = null;
  }
};
