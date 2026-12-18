import { errorMessage } from "../../shared/error-message";
import { join } from "node:path";
import type { Subprocess } from "bun";
import { isDevBuild } from "../build-info";
import { backendDir } from "../paths";
import { logger } from "../utils/index";

const BACKEND_PORT = isDevBuild() ? 5001 : 5000;
const BACKEND_EXECUTABLE = "IdleonHelperBackend.exe";
const STARTUP_CHECK_DELAY = 100;

let backendProcess: Subprocess<"ignore", "pipe", "pipe"> | null = null;

const isRunning = (): boolean =>
  backendProcess !== null && backendProcess.exitCode === null;

// Forwards the backend's output to the logger, one line per entry.
const pipeToLogger = async (
  stream: ReadableStream<Uint8Array>,
  level: "log" | "error"
): Promise<void> => {
  const decoder = new TextDecoder();
  for await (const chunk of stream) {
    const lines = decoder.decode(chunk, { stream: true }).trim().split("\n");
    for (const line of lines) {
      if (line) {
        logger[level](`[Backend] ${line}`);
      }
    }
  }
};

export const startBackend = async (): Promise<void> => {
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
  let proc: Subprocess<"ignore", "pipe", "pipe">;
  try {
    proc = Bun.spawn([execPath, `--urls=http://127.0.0.1:${BACKEND_PORT}`], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      env: process.env,
      windowsHide: true,
      onExit: (exited, code) => {
        logger.log(`Backend process exited with code: ${code}`);
        if (backendProcess === exited) {
          backendProcess = null;
        }
      },
    });
  } catch (error) {
    const message = errorMessage(error);
    logger.error(`Failed to spawn backend process: ${message}`);
    throw new Error(`Failed to spawn backend: ${message}`);
  }

  backendProcess = proc;
  void pipeToLogger(proc.stdout, "log");
  void pipeToLogger(proc.stderr, "error");

  await Bun.sleep(STARTUP_CHECK_DELAY);
  if (proc.exitCode !== null) {
    logger.error("Backend process failed to start");
    throw new Error("Backend process failed to start");
  }
  logger.log(`Backend process started successfully on port ${BACKEND_PORT}`);
};

// Synchronous: it runs in the before-quit handler, right before a hard exit.
export const stopBackend = (): void => {
  if (!isRunning()) {
    return;
  }

  logger.log("Stopping backend process");
  try {
    backendProcess?.kill();
    logger.log("Backend process stopped");
  } catch (error) {
    logger.error(`Failed to stop backend: ${errorMessage(error)}`);
  } finally {
    backendProcess = null;
  }
};
