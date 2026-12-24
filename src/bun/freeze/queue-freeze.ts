// What the Queue does about a Frozen game (#459): the Freeze check of its Runs
// and the block that a check without a good end leads to, put together with the
// Game restart. What a proof leads to stands here, in one place.

import type { FreezeActivity, NewFreezeNotice } from "../../shared/freeze";
import type { GameControl } from "../game/game-control";
import type { QueueEngine } from "../queue/engine";
import { logger } from "../utils/logger";
import { createBlockedLook } from "./blocked-look";
import { createFalseProofs } from "./false-proof";
import { createFreezeCheck, type FreezeCheckDeps } from "./freeze-check";
import { createGameRestart, type GameRestartDeps } from "./game-restart";
import { keepCharacter } from "./kept-character";
import { type BackInPlay, createQueueBlock } from "./queue-block";

export type QueueFreezeDeps = Pick<FreezeCheckDeps, "game" | "openLocalSave"> &
  Pick<GameRestartDeps, "leavesAuto" | "keptFrameDir"> & {
    control: GameControl;
    publish: (activity: FreezeActivity | null) => void;
    /** Shows whether "restart a frozen game" is on. */
    publishSwitch: (isOn: boolean) => void;
    addNotice: (notice: NewFreezeNotice) => void;
    /** The Queue; asked for late, because the engine is made with this. */
    engine: () => Pick<
      QueueEngine,
      "cutOff" | "goOn" | "allowAdhoc" | "runOwn" | "get"
    >;
    /** Hears with which game and character the Queue goes on, before it does. */
    onBack?: (back: BackInPlay | null) => void;
  };

export const createQueueFreeze = (deps: QueueFreezeDeps) => {
  const { control, game, openLocalSave, publish, engine } = deps;
  const falseProofs = createFalseProofs(control);
  const block = createQueueBlock({
    look: createBlockedLook({ game, control, falseProofs }),
    publish,
    canTry: () => restart.isAllowed(),
    arrives: (process, takesAnyone) => restart.arrives(process, takesAnyone),
    goOn: (back) => {
      restart.forget(back);
      engine().allowAdhoc();
      deps.onBack?.(back);
      engine().goOn();
    },
  });
  const restart = createGameRestart({
    control,
    engine,
    block,
    falseProofs,
    publish,
    publishSwitch: deps.publishSwitch,
    addNotice: deps.addNotice,
    leavesAuto: deps.leavesAuto,
    keptFrameDir: deps.keptFrameDir,
  });
  const { watchRun } = createFreezeCheck({
    control,
    game,
    openLocalSave,
    publish,
    // The block comes first, or the next Run may start at once.
    onProof: async (proof) => {
      const { picture, since, save } = proof;
      block.block(
        { kind: "frozen", since, canRestart: true },
        { process: picture.process, proven: picture, character: null }
      );
      block.keep(await keepCharacter({ game: game(), control, save }));
      restart.proven(proof);
      if (restart.isAllowed() && (await restart.hasChanged())) {
        logger.warn(
          "game restart: the game changed at the last look, so it is not restarted"
        );
        restart.forget();
        block.release();
        // A Run that was stopped meanwhile left the Queue waiting.
        engine().goOn();
        return;
      }
      // The Run ends before the restart begins, so nothing else has the game.
      await engine().cutOff({ frozeAt: since, isLast: restart.isAgain() });
      restart.begin();
    },
    onNoProof: async (because, { process }, since) => {
      block.block(
        { kind: "no-proof", because },
        { process, proven: null, character: null }
      );
      await engine().cutOff({ frozeAt: since, sparesCompleted: true });
    },
  });
  return {
    block,
    watchRun,
    restart,
    /** What the player does to the Queue, for the engine to tell. */
    onEmptied: (): void => {
      restart.drop();
      block.dropCharacter();
    },
    onPause: restart.pause,
    /** Go on with the restart, or with whoever is in play (#461). */
    onResume: (): void => {
      if (!restart.goOn(true)) {
        block.goOnWithAnyone();
      }
    },
  } as const;
};
