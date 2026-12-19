import { join } from "node:path";
import { COMPASS_NODE_DEFS } from "@/shared/compass-config";
import type { Game, Point, Target } from "../../../game/game";
import { getDragOptionsFromPreset } from "../../../game/game-defaults";
import { assetsDir } from "../../../paths";
import {
  type CancellationToken,
  delay,
} from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { navigation } from "../../game-nav/index";

const SCROLL_IN_TIMES = 8;
export const WHEEL_DELTA = 120;

export const COMPASS_CENTER: Point = { x: 539, y: 269 };

const DISMISS_PANEL_MAX_ATTEMPTS = 10;

export const dismissPanel = async (game: Game): Promise<boolean> => {
  for (let attempt = 0; attempt < DISMISS_PANEL_MAX_ATTEMPTS; attempt++) {
    const hasCost = await game.look({ image: "compass/compass_cost" });
    if (hasCost.length === 0) {
      return true;
    }
    await game.clickWhenSeen({ image: "compass/compass" });
  }
  return false;
};

export const loadGraph = async (): Promise<Record<string, string[]>> => {
  const graphPath = join(assetsDir(), "compass", "graph.json");
  return (await Bun.file(graphPath).json()) as Record<string, string[]>;
};

export const calibrateCompassCenter = async (game: Game): Promise<Point> => {
  logger.log("Calibrating compass center from corner images...");
  const corners = await game.waitFor({
    topLeft: { image: "compass/compass_top_left" },
    bottomRight: { image: "compass/compass_bottom_right" },
  });
  if (corners.topLeft.length === 0) {
    throw new Error("Compass top-left corner not found");
  }
  if (corners.bottomRight.length === 0) {
    throw new Error("Compass bottom-right corner not found");
  }
  const tl = corners.topLeft[0]!.point;
  const br = corners.bottomRight[0]!.point;
  const center = {
    x: Math.round((tl.x + br.x) / 2),
    y: Math.round((tl.y + br.y) / 2),
  };
  logger.log(
    `Compass center: (${center.x}, ${center.y}) -> copy this into COMPASS_CENTER`
  );
  return center;
};

export const openCompass = async (game: Game): Promise<void> => {
  const clicked = await navigation.findAttackSkill(
    "ui/attacks/attack_compass",
    game,
    "Compass"
  );
  if (!clicked) {
    throw new Error("Compass skill not found on attack bar");
  }
};

export const scrollInAtCenter = async (
  game: Game,
  center: Point
): Promise<void> => {
  logger.log(`Scrolling in ${SCROLL_IN_TIMES} times...`);
  await game.scroll(center, WHEEL_DELTA, { times: SCROLL_IN_TIMES });
};

/** Every compass node as a named Target, optionally leaving some out. */
export const nodeTargets = (exclude?: string): Record<string, Target> => {
  const targets: Record<string, Target> = {};
  for (const def of COMPASS_NODE_DEFS) {
    if (def.id === exclude) {
      continue;
    }
    targets[def.id] = { image: def.image };
  }
  return targets;
};

export const findAnyNode = async (
  game: Game,
  token: CancellationToken
): Promise<{ id: string; point: Point }> => {
  logger.log("Scanning for any visible node...");

  token.throwIfCancelled();
  const results = await game.look(nodeTargets());

  for (const [id, sightings] of Object.entries(results)) {
    if (sightings.length > 0) {
      logger.log(`Found node: ${id}`);
      return { id, point: sightings[0]!.point };
    }
  }

  throw new Error("No compass node found on screen");
};

export const findPath = (
  from: string,
  to: string,
  graph: Record<string, string[]>,
  exclude?: Set<string>
): string[] | null => {
  if (from === to) {
    return [from];
  }
  const queue: string[][] = [[from]];
  const seen = new Set([from]);
  while (queue.length > 0) {
    const path = queue.shift()!;
    const current = path.at(-1)!;
    for (const neighbor of graph[current] ?? []) {
      if (exclude?.has(neighbor)) {
        continue;
      }
      if (neighbor === to) {
        return [...path, neighbor];
      }
      if (!seen.has(neighbor)) {
        seen.add(neighbor);
        queue.push([...path, neighbor]);
      }
    }
  }
  return null;
};

const CENTER_TOLERANCE = 16;
const FAST_FIND = { timeoutMs: 250 };
const NODE_THRESHOLD = 0.9;

export const centerNode = async (
  nodeId: string,
  center: Point,
  game: Game,
  opts?: { quiet?: boolean }
): Promise<boolean> => {
  const quiet = opts?.quiet ?? false;
  const def = COMPASS_NODE_DEFS.find((d) => d.id === nodeId);
  if (!def) {
    throw new Error(`Unknown node: ${nodeId}`);
  }
  const node: Target = { image: def.image, threshold: NODE_THRESHOLD };
  const result = await game.waitFor(node, FAST_FIND);
  if (result.length === 0) {
    if (!quiet) {
      logger.log(`    "${nodeId}" not visible within ${FAST_FIND.timeoutMs}ms`);
    }
    return false;
  }
  await game.drag(result[0]!.point, center, {
    ...getDragOptionsFromPreset("2x"),
    instant: true,
  });

  // Verify centering — re-drag if the node landed off-center
  const verify = await game.waitFor(node, FAST_FIND);
  if (verify.length > 0) {
    const pos = verify[0]!.point;
    const dx = Math.abs(pos.x - center.x);
    const dy = Math.abs(pos.y - center.y);
    if (dx > CENTER_TOLERANCE || dy > CENTER_TOLERANCE) {
      if (!quiet) {
        logger.log(`    "${nodeId}" off-center by (${dx}, ${dy}), re-dragging`);
      }
      await game.drag(pos, center, {
        ...getDragOptionsFromPreset("8x"),
        instant: true,
      });
    }
  }

  // const dismissed = await dismissPanel(game);
  // if (!(dismissed || quiet)) {
  //   logger.log(`    "${nodeId}" panel did not dismiss cleanly`);
  // }

  return true;
};

export const centerNodeOrThrow = async (
  nodeId: string,
  center: Point,
  game: Game
): Promise<void> => {
  const ok = await centerNode(nodeId, center, game);
  if (!ok) {
    throw new Error(`Node "${nodeId}" not found on screen`);
  }
};

const formatAttempt = (path: string[], failedAt?: string): string => {
  if (!failedAt) {
    return path.join(" -> ");
  }
  return path.map((n) => (n === failedAt ? `[${n}]` : n)).join(" -> ");
};

export const navigateToNode = async (
  from: string,
  to: string,
  center: Point,
  graph: Record<string, string[]>,
  game: Game,
  token: CancellationToken,
  opts?: { quiet?: boolean }
): Promise<{ arrived: boolean; currentNode: string; locked: Set<string> }> => {
  const quiet = opts?.quiet ?? false;
  const lockedNodes = new Set<string>();
  const attempts: { path: string[]; failedAt?: string }[] = [];
  let current = from;

  if (!quiet) {
    logger.log(`Navigating: "${current}" -> "${to}"`);
  }

  while (current !== to) {
    token.throwIfCancelled();
    const path = findPath(current, to, graph, lockedNodes);
    if (!path) {
      if (quiet) {
        for (const a of attempts) {
          logger.log(`  Tried: ${formatAttempt(a.path, a.failedAt)}`);
        }
      }
      logger.error(
        `  No path from "${current}" to "${to}" - locked: [${[...lockedNodes].join(", ") || "none"}]`
      );
      return { arrived: false, currentNode: current, locked: lockedNodes };
    }

    const attempt: { path: string[]; failedAt?: string } = { path: [...path] };
    attempts.push(attempt);

    const hops = path.length - 1;
    if (!quiet) {
      logger.log(`  Route (${hops} hops): ${path.join(" -> ")}`);
    }

    for (let i = 1; i < path.length; i++) {
      token.throwIfCancelled();
      const nextNode = path[i]!;
      if (!quiet) {
        logger.log(`  Hop ${i}/${hops}: "${current}" -> "${nextNode}"`);
      }

      let ok = await centerNode(nextNode, center, game, { quiet });
      if (!ok) {
        if (!quiet) {
          logger.log(`    Retry after dismissPanel for "${nextNode}"`);
        }
        await delay(200, token);

        await dismissPanel(game);
        ok = await centerNode(nextNode, center, game, { quiet });
      }
      if (!ok) {
        attempt.failedAt = nextNode;
        if (!quiet) {
          logger.log(
            `    "${nextNode}" unreachable from "${current}" (image not found - locked or off-screen). Rerouting...`
          );
        }
        lockedNodes.add(nextNode);
        break;
      }
      current = nextNode;
    }
  }

  if (!quiet) {
    logger.log(`Arrived at "${to}"`);
  }
  return { arrived: true, currentNode: to, locked: lockedNodes };
};
