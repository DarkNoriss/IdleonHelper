import type { UpgraderStep } from "@/types/upgrader";
import type { Game } from "../../../game/game";
import { getClickOptionsFromPreset } from "../../../game/game-defaults";
import {
  type CancellationToken,
  delay,
} from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import type { EnsureOpen } from "./openers";
import {
  placementFor,
  UPGRADER_CLICK_SETTLE_MS,
  UPGRADER_SCROLL_SETTLE_MS,
  UPGRADER_UI_MATCHER,
  type UpgraderGeometry,
} from "./upgrader-constants";

const CLICK_OPTIONS_125X = getClickOptionsFromPreset("1.25x");

export type UpgraderConfig = {
  ensureOpen: EnsureOpen;
  // In-game panel's total row count (visible + locked placeholders). Source
  // of truth is the skill's *_UPGRADE_DEFS.length - sets maxTopRow + scroll
  // pitch. Per-skill because tesseract has 63 rows, grimoire 55, sushi 45.
  totalRows: number;
  geometry: UpgraderGeometry;
  upgradeNameOf: (index: number) => string;
  logPrefix: string;
};

export async function runUpgraderLoop(
  steps: readonly UpgraderStep[],
  config: UpgraderConfig,
  dryRun: boolean,
  game: Game,
  token: CancellationToken
): Promise<void> {
  if (steps.length === 0) {
    logger.log(`${config.logPrefix} - no steps, exiting`);
    return;
  }

  const dryLabel = dryRun ? " (dry-run)" : "";
  logger.log(
    `${config.logPrefix} - starting with ${steps.length} step(s)${dryLabel}`
  );

  const opened = await config.ensureOpen(game);
  if (!opened) {
    return;
  }

  let currentTopRow = 0;

  for (let i = 0; i < steps.length; i++) {
    token.throwIfCancelled();
    const step = steps[i];
    if (!step) {
      continue;
    }
    const { scrollbar, click, topRow } = placementFor(
      step.index,
      config.totalRows,
      config.geometry
    );
    const name = config.upgradeNameOf(step.index);
    const transition =
      step.fromLevel === undefined
        ? `x${step.levels}`
        : `${step.fromLevel} -> ${step.fromLevel + step.levels}`;

    logger.log(
      `${config.logPrefix} - [${i + 1}/${steps.length}] #${step.index} ${name} ${transition}`
    );

    if (topRow !== currentTopRow) {
      await game.click(scrollbar);
      // Required: without this settle, ~5% of consecutive scrolls fire
      // before the handle finishes animating and miss the target row.
      await delay(UPGRADER_SCROLL_SETTLE_MS, token);
      currentTopRow = topRow;
    }

    if (dryRun) {
      const shot = await game.snapshot({ matcher: UPGRADER_UI_MATCHER });
      logger.log(
        `${config.logPrefix} - dry-run would click @ (${click.x}, ${click.y}) - screenshot ${shot.path}`
      );
      continue;
    }

    await game.click(click, { ...CLICK_OPTIONS_125X, times: step.levels });
    await delay(UPGRADER_CLICK_SETTLE_MS, token);
  }

  logger.log(`${config.logPrefix} - finished${dryLabel}`);
}
