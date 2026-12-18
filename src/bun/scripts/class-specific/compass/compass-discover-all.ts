import { join } from "node:path";
import { COMPASS_NODE_DEFS } from "@/shared/compass-config";
import type { Game } from "../../../game/game";
import { assetsDir } from "../../../paths";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/index";
import { defineScript } from "../../define-script";
import {
  COMPASS_CENTER,
  centerNodeOrThrow,
  findAnyNode,
  findPath,
  nodeTargets,
  openCompass,
  scrollInAtCenter,
} from "./compass-utils";

const visitNode = async (
  nodeId: string,
  game: Game,
  token: CancellationToken
): Promise<string[]> => {
  token.throwIfCancelled();
  const results = await game.look(nodeTargets(nodeId));

  const neighbors: string[] = [];
  for (const [id, sightings] of Object.entries(results)) {
    if (sightings.length > 0) {
      neighbors.push(id);
    }
  }
  return neighbors;
};

export default defineScript({
  id: "classSpecific.compass.discoverAll",
  name: "Compass Discover All",
  run: async ({ token, game }) => {
    const graph: Record<string, string[]> = {};
    const visited = new Set<string>();

    await openCompass(game);
    await scrollInAtCenter(game, COMPASS_CENTER);

    const startNode = await findAnyNode(game, token);
    logger.log(`Starting from: ${startNode.id}`);
    await game.drag(startNode.point, COMPASS_CENTER, { instant: true });

    const startNeighbors = await visitNode(startNode.id, game, token);
    graph[startNode.id] = startNeighbors;
    visited.add(startNode.id);
    let currentId = startNode.id;

    logger.log(
      `[1/${COMPASS_NODE_DEFS.length}] ${startNode.id} -> [${startNeighbors.join(", ")}]`
    );

    while (visited.size < COMPASS_NODE_DEFS.length) {
      token.throwIfCancelled();

      const neighbors = graph[currentId] ?? [];
      const next = neighbors.find((n) => !visited.has(n));

      if (next) {
        await centerNodeOrThrow(next, COMPASS_CENTER, game);
        const nextNeighbors = await visitNode(next, game, token);
        graph[next] = nextNeighbors;
        visited.add(next);
        currentId = next;

        logger.log(
          `[${visited.size}/${COMPASS_NODE_DEFS.length}] ${next} -> [${nextNeighbors.join(", ")}]`
        );
        continue;
      }

      let backtrackTarget: string | null = null;
      let shortestPath: string[] | null = null;

      for (const [nodeId, nodeNeighbors] of Object.entries(graph)) {
        if (nodeNeighbors.some((n) => !visited.has(n))) {
          const path = findPath(currentId, nodeId, graph);
          if (path && (!shortestPath || path.length < shortestPath.length)) {
            backtrackTarget = nodeId;
            shortestPath = path;
          }
        }
      }

      if (!(backtrackTarget && shortestPath)) {
        break;
      }

      for (let i = 1; i < shortestPath.length; i++) {
        await centerNodeOrThrow(shortestPath[i]!, COMPASS_CENTER, game);
      }
      currentId = backtrackTarget;
    }

    const unreachable = COMPASS_NODE_DEFS.filter((d) => !visited.has(d.id)).map(
      (d) => d.id
    );
    if (unreachable.length > 0) {
      logger.log(`Unreachable nodes: [${unreachable.join(", ")}]`);
    }

    // Written into the bundle's assets copy; copy it back to
    // resources/assets/compass/graph.json to keep it.
    const savePath = join(assetsDir(), "compass", "graph.json");
    await Bun.write(savePath, JSON.stringify(graph, null, 2));

    logger.log(`Discover All: graph saved to ${savePath}`);
  },
});
