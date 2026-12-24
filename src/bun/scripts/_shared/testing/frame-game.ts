// The looks of a Game answered by the built backend from one saved Frame
// (ADR 0006), for tests of a Target or a text on real Frames.

import { join } from "node:path";
import {
  type ClassifyRequest,
  type Game,
  isTarget,
  namedTargets,
  type ReadSlotsRequest,
  type ReadTextRequest,
  type Sighting,
  type Target,
  type Targets,
} from "../../../game/game";
import { gameDefaults } from "../../../game/game-defaults";
import { resolveImagePath } from "../../../game/image-path";
import type { TestBackend } from "../../../game/test-backend";
import { createFakeGame } from "./fake-game";

const ASSETS = join(import.meta.dir, "../../../../../resources/assets");

export const createFrameGame = (backend: TestBackend, frame: string): Game => {
  const ask = async <T>(op: string, args: object): Promise<T> => {
    const { result, error } = await backend.send(op, {
      ...args,
      debug: false,
      frame,
    });
    if (error) {
      throw new Error(error.message);
    }
    return result as T;
  };
  return {
    ...createFakeGame().game,
    look: (async (asked: Target | Targets) => {
      const { sightings } = await ask<{
        sightings: Record<string, Sighting[]>;
      }>("look", {
        targets: Object.fromEntries(
          Object.entries(namedTargets(asked)).map(
            ([name, { image, matcher, region, threshold }]) => [
              name,
              {
                image: resolveImagePath(image, ASSETS),
                matcher: matcher ?? { kind: "gray" },
                region: region ?? null,
                threshold: threshold ?? gameDefaults.threshold,
              },
            ]
          )
        ),
      });
      return isTarget(asked) ? sightings.target : sightings;
    }) as unknown as Game["look"],
    readSlots: (request: ReadSlotsRequest) =>
      ask("readSlots", {
        ...request,
        label: {
          ...request.label,
          glyphs: request.label.glyphs.map(({ value, image }) => ({
            value,
            image: resolveImagePath(image, ASSETS),
          })),
        },
      }),
    readText: (request: ReadTextRequest) =>
      ask("readText", {
        ...request,
        glyphs: request.glyphs.map(({ text, image }) => ({
          text,
          image: resolveImagePath(image, ASSETS),
        })),
      }),
    readSlots: (request: ReadSlotsRequest) =>
      ask("readSlots", {
        ...request,
        label: {
          ...request.label,
          glyphs: request.label.glyphs.map(({ value, image }) => ({
            value,
            image: resolveImagePath(image, ASSETS),
          })),
        },
      }),
    classify: async (request: ClassifyRequest) =>
      (
        await ask<{ results: Awaited<ReturnType<Game["classify"]>> }>(
          "classify",
          {
            threshold: gameDefaults.threshold,
            ...request,
            templates: request.templates.map((image) =>
              resolveImagePath(image, ASSETS)
            ),
          }
        )
      ).results,
  };
};
