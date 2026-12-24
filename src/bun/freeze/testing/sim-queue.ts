// The app's Queue on the game sim (#481): the engine, the Freeze check, the
// block and what they publish, wired as in `queue/index.ts`.

import type { ScriptMap } from "../../../types/scripts";
import { openGameRun } from "../../game/game-run";
import { createQueueEngine } from "../../queue/engine";
import { createFreezeBoard } from "../../queue/freeze-board";
import type { ScriptDescriptor } from "../../scripts/define-script";
import type { BackInPlay } from "../queue-block";
import { createQueueFreeze } from "../queue-freeze";
import type { GameSim } from "./game-sim";

/** How a Run ended, as its transcript has it. */
export type SimRunEnd = { id: string; outcome: string; at: number };

export const createSimQueue = (
  sim: GameSim,
  scripts: Record<
    string,
    ScriptDescriptor["run"] | Omit<ScriptDescriptor, "id" | "name">
  >,
  /** Whether a Script that starts over will set AUTO itself. */
  leavesAuto: () => boolean = () => false
) => {
  const starts: string[] = [];
  const ends: SimRunEnd[] = [];
  const published: string[] = [];
  const recorded: string[] = [];
  const backs: (BackInPlay | null)[] = [];
  const board = createFreezeBoard(({ activity }) =>
    published.push(activity?.kind ?? "none")
  );
  const freeze = createQueueFreeze({
    control: sim.control,
    game: sim.game,
    openLocalSave: sim.openLocalSave,
    publish: board.setActivity,
    publishSwitch: board.setRestartOn,
    addNotice: board.addNotice,
    leavesAuto,
    keptFrameDir: (runId) => `C:/kept/${runId}-frames`,
    engine: () => engine,
    onBack: (back) => {
      backs.push(back);
      engine.gameIsBack(back);
    },
  });
  const engine = createQueueEngine({
    openRun: (run, options) => {
      if (options?.recordTo !== undefined) {
        recorded.push(options.recordTo);
      }
      return openGameRun(sim.adapter, run, options);
    },
    openProbeRun: () => {
      const run = openGameRun(sim.adapter);
      const probe = { look: run.game.look, click: run.game.click };
      return { ...run, probe } as unknown as ReturnType<
        Parameters<typeof createQueueEngine>[0]["openProbeRun"]
      >;
    },
    emit: () => {},
    addNotice: board.addNotice,
    isBlocked: freeze.block.isBlocked,
    onResume: freeze.onResume,
    onPause: freeze.onPause,
    onEmptied: freeze.onEmptied,
    watchRun: freeze.watchRun,
    transcript: {
      begin: ({ scriptId, runId }) => {
        starts.push(scriptId);
        if (scriptId === "game-restart") {
          sim.isRestart(runId);
        }
      },
      end: ({ scriptId }, outcome) =>
        ends.push({ id: scriptId, outcome, at: Date.now() }),
    },
  });
  engine.registerScripts(
    Object.entries(scripts).map(([id, script]) => ({
      id,
      name: id,
      recurring: false,
      ...(typeof script === "function" ? { run: script } : script),
    }))
  );
  return {
    engine,
    block: freeze.block,
    restart: freeze.restart,
    /** The Runs that started and ended, by script. */
    starts,
    ends,
    /** The folders of the Runs that were recorded. */
    recorded,
    /** What the player was shown, one word per change. */
    published,
    /** With what the Queue went on after each block. */
    backs,
    activity: () => board.get().activity,
    notices: () => board.get().notices,
    enqueue: (id: string, recordTo?: string): string =>
      engine.enqueue(
        id as keyof ScriptMap,
        [],
        recordTo === undefined ? {} : { recordTo }
      ).itemId,
    runAdhoc: (id: string): string =>
      engine.runAdhoc(id as keyof ScriptMap, []).itemId,
    /** Ends every timer of the Queue. */
    close: (): void => {
      sim.playerActs();
      engine.stopAll();
      freeze.block.end();
    },
  };
};

export type SimQueue = ReturnType<typeof createSimQueue>;
