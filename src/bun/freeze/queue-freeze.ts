// What the Queue does about a Frozen game (#459): the Freeze check of its Runs
// and the block that a check without a good end leads to, put together. What a
// proof leads to stands here, in one place.

import type { FreezeActivity } from "../../shared/freeze";
import type { QueueEngine } from "../queue/engine";
import { createBlockedLook } from "./blocked-look";
import { createFreezeCheck, type FreezeCheckDeps } from "./freeze-check";
import { createQueueBlock } from "./queue-block";

export type QueueFreezeDeps = Pick<
  FreezeCheckDeps,
  "control" | "game" | "openLocalSave"
> & {
  publish: (activity: FreezeActivity | null) => void;
  /** The Queue; asked for late, because the engine is made with this. */
  engine: () => Pick<QueueEngine, "cutOff" | "goOn">;
};

export const createQueueFreeze = (deps: QueueFreezeDeps) => {
  const { control, game, openLocalSave, publish, engine } = deps;
  const block = createQueueBlock({
    look: createBlockedLook({ game, control }),
    publish,
    goOn: () => engine().goOn(),
  });
  const { watchRun } = createFreezeCheck({
    control,
    game,
    openLocalSave,
    publish,
    // The block comes first, or the next Run may start at once.
    onProof: async ({ picture, since }) => {
      block.block({ kind: "frozen", since }, picture);
      await engine().cutOff({ frozeAt: since });
    },
    onNoProof: async (because, since) => {
      block.block({ kind: "no-proof", because });
      await engine().cutOff({ frozeAt: since });
    },
  });
  return { block, watchRun } as const;
};
