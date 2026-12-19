import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { resolveImagePath } from "../../../game/image-path";
import { assetsDir } from "../../../paths";
import { logger } from "../../../utils/index";
import { runContext } from "../../../utils/run-context";
import { transcriptPathFor } from "../../../utils/transcript-sink";
import { defineScript, type NextRun } from "../../define-script";
import { runAutoCycle } from "./auto";
import { DOUBLER_MODE_ON } from "./shop";
import {
  runSushiMode,
  SUSHI_MODES,
  type SushiMode,
  type SushiSettings,
  type SushiUpgradeBuy,
} from "./sushi-modes";

/** Doubler mode is checked once its template exists (none captured yet, #239). */
const doublerTarget = () =>
  existsSync(resolveImagePath(DOUBLER_MODE_ON.image, assetsDir()))
    ? DOUBLER_MODE_ON
    : null;

/** Frames with Unreadable Slots go beside the Run's transcript. */
const frameDirOfRun = (): string | undefined => {
  const runId = runContext.getStore()?.runId;
  if (runId === undefined) {
    return undefined;
  }
  const dir = join(dirname(transcriptPathFor(runId)), `${runId}-frames`);
  mkdirSync(dir, { recursive: true });
  return dir;
};

const log = (level: "info" | "warn" | "error", msg: string): void =>
  level === "error"
    ? logger.error(msg)
    : level === "warn"
      ? logger.warn(msg)
      : logger.log(msg);

/**
 * The one Sushi Station Script; its mode is the first Run arg, the settings
 * the second, the `upgrade` mode's buy list the third. `auto` plays one
 * Cycle and returns when the next is due (ADR 0012); the other modes run once.
 */
export default defineScript<
  [SushiMode, SushiSettings?, SushiUpgradeBuy[]?],
  NextRun | undefined
>({
  id: "world7.sushiStation.sushi",
  name: "Sushi Station",
  run: async ({ token, game, save, onExit, args: [mode, settings, buys] }) => {
    if (!SUSHI_MODES.includes(mode)) {
      logger.error(`sushi: unknown mode ${String(mode)}`);
      return undefined;
    }
    const frameDir = frameDirOfRun();
    const common = {
      game,
      save,
      token,
      onExit,
      log,
      doubler: doublerTarget(),
      ...(settings === undefined ? {} : { settings }),
      ...(frameDir === undefined ? {} : { frameDir }),
    };
    if (mode === "auto") {
      return await runAutoCycle(common);
    }
    await runSushiMode({
      ...common,
      mode,
      ...(buys === undefined ? {} : { buys }),
    });
    return undefined;
  },
});
