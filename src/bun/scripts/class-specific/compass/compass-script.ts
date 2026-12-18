import {
  COMPASS_MINOR_NODE_DEFS,
  COMPASS_NODE_DEFS,
} from "@/shared/compass-config";
import type { MinorNodeWithParent } from "@/types/compass";
import type { UpgraderStep } from "@/types/upgrader";
import { COMPASS_UPGRADE_DEFS } from "../../../../parsers/compass-data";
import { getClickOptionsFromPreset } from "../../../game/game-defaults";
import { logger } from "../../../utils/index";
import { defineScript } from "../../define-script";
import {
  COMPASS_CENTER,
  dismissPanel,
  findAnyNode,
  loadGraph,
  navigateToNode,
  openCompass,
  scrollInAtCenter,
} from "./compass-utils";

type ResolvedUpgrade =
  | { type: "standard"; id: string; levels: number; label: string }
  | {
      type: "minor";
      minor: MinorNodeWithParent;
      levels: number;
      label: string;
    };

const ALL_NODE_IDS = new Set([
  ...COMPASS_NODE_DEFS.map((n) => n.id),
  ...COMPASS_MINOR_NODE_DEFS.map((n) => n.id),
]);

// Mirrors the dash-casing in compass-parser.ts so def names land on the same
// id table the standalone parser produces (e.g. "Faster Attack Speed" ->
// "faster-attack-speed", which then matches "compass-faster-attack-speed").
const defNameToNodeName = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const findMatch = (name: string): string | undefined => {
  if (ALL_NODE_IDS.has(name)) {
    return name;
  }
  for (const id of ALL_NODE_IDS) {
    if (id.endsWith(`-${name}`)) {
      return id;
    }
  }
  return undefined;
};

const resolveStep = (step: UpgraderStep): ResolvedUpgrade | null => {
  const def = COMPASS_UPGRADE_DEFS[step.index];
  if (!def) {
    return null;
  }
  const matchedId = findMatch(defNameToNodeName(def.name));
  if (!matchedId) {
    return null;
  }

  const minor = COMPASS_MINOR_NODE_DEFS.find((m) => m.id === matchedId);
  if (minor) {
    return { type: "minor", minor, levels: step.levels, label: def.name };
  }

  const standard = COMPASS_NODE_DEFS.find((n) => n.id === matchedId);
  if (standard) {
    return {
      type: "standard",
      id: standard.id,
      levels: step.levels,
      label: def.name,
    };
  }

  return null;
};

export default defineScript<[UpgraderStep[]]>({
  id: "classSpecific.compass.run",
  name: "Compass",
  run: async ({ token, game, args: [steps] }) => {
    logger.log(`Compass: processing ${steps.length} upgrades`);

    // Setup
    await openCompass(game);
    await scrollInAtCenter(game, COMPASS_CENTER);

    await dismissPanel(game);

    // Find starting position
    const startNode = await findAnyNode(game, token);
    logger.log(`Starting from: ${startNode.id}`);
    await game.drag(startNode.point, COMPASS_CENTER, { instant: true });

    const graph = await loadGraph();
    let currentNode = startNode.id;

    for (let i = 0; i < steps.length; i++) {
      token.throwIfCancelled();
      const step = steps[i]!;
      const def = COMPASS_UPGRADE_DEFS[step.index];
      const label = def?.name ?? `index-${step.index}`;
      logger.log(`[${i + 1}/${steps.length}] ${label} +${step.levels}`);

      const resolved = resolveStep(step);
      if (!resolved) {
        logger.log(`  SKIP: no matching node for "${label}"`);
        continue;
      }

      // Determine navigation target and click point
      const navTarget =
        resolved.type === "minor" ? resolved.minor.parent : resolved.id;
      const clickPoint =
        resolved.type === "minor" ? resolved.minor.offset : COMPASS_CENTER;

      // Navigate
      if (currentNode !== navTarget) {
        const result = await navigateToNode(
          currentNode,
          navTarget,
          COMPASS_CENTER,
          graph,
          game,
          token
        );

        if (!result.arrived) {
          logger.log(
            `  SKIP: could not reach "${navTarget}" (locked or unreachable)`
          );
          currentNode = result.currentNode;
          continue;
        }
      }
      currentNode = navTarget;

      let panelIntervalOpened = 0;
      while (panelIntervalOpened < 10) {
        const hasCost = await game.look({ image: "compass/compass_cost" });

        if (hasCost.length > 0) {
          break;
        }

        await game.click(clickPoint);
        panelIntervalOpened++;
      }

      // Click upgrade button
      const panelState = await game.waitFor({
        upgrade: { image: "compass/compass_upgrade", threshold: 0.995 },
        upgradeOff: { image: "compass/compass_upgrade_off", threshold: 0.995 },
      });

      if (panelState.upgrade.length > 0) {
        const fastClick = getClickOptionsFromPreset("2x");
        await game.click(panelState.upgrade[0]!.point, {
          times: resolved.levels,
          ...fastClick,
        });
      } else if (panelState.upgradeOff.length > 0) {
        logger.log("  Upgrade not available");
      } else {
        logger.log("  ERROR: upgrade panel not detected");
      }

      await dismissPanel(game);
    }

    logger.log(`Compass: done (${steps.length} upgrades processed)`);
  },
});
