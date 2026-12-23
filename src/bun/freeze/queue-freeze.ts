// What the Queue does about a Frozen game (#459): the Freeze check of its Runs
// and the block that a check without a good end leads to, put together. What a
// proof leads to stands here, in one place.

import type { FreezeActivity } from "../../shared/freeze";
import type { QueueSnapshot } from "../../types/scripts";
import type { GameControl } from "../game/game-control";
import type { QueueEngine } from "../queue/engine";
import { createBlockedLook } from "./blocked-look";
import { createFreezeCheck, type FreezeCheckDeps } from "./freeze-check";
import { keepCharacter } from "./kept-character";
import { type BackInPlay, createQueueBlock } from "./queue-block";

export type QueueFreezeDeps = Pick<
  FreezeCheckDeps,
  "game" | "openLocalSave"
> & {
  control: FreezeCheckDeps["control"] &
    Pick<GameControl, "keepName" | "compareName">;
  publish: (activity: FreezeActivity | null) => void;
  /** The Queue; asked for late, because the engine is made with this. */
  engine: () => Pick<QueueEngine, "cutOff" | "goOn">;
  /** Hears with which game and character the Queue goes on, before it does. */
  onBack?: (back: BackInPlay | null) => void;
};

export const createQueueFreeze = (deps: QueueFreezeDeps) => {
  const { control, game, openLocalSave, publish, engine } = deps;
  const block = createQueueBlock({
    look: createBlockedLook({ game, control }),
    publish,
    goOn: (back) => {
      deps.onBack?.(back);
      engine().goOn();
    },
  });
  const { watchRun } = createFreezeCheck({
    control,
    game,
    openLocalSave,
    publish,
    // The block comes first, or the next Run may start at once.
    onProof: async ({ picture, since, save }) => {
      block.block(
        { kind: "frozen", since },
        { process: picture.process, proven: picture, character: null }
      );
      block.keep(await keepCharacter({ game: game(), control, save }));
      await engine().cutOff({ frozeAt: since });
    },
    onNoProof: async (because, { process }, since) => {
      block.block(
        { kind: "no-proof", because },
        { process, proven: null, character: null }
      );
      await engine().cutOff({ frozeAt: since });
    },
  });
  return {
    block,
    watchRun,
    /** Call it with every change of the Queue. */
    queueChanged: ({ queue }: Pick<QueueSnapshot, "queue">): void => {
      if (queue.length === 0) {
        block.dropCharacter();
      }
    },
  } as const;
};
