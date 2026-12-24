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
  >
) => {
  const starts: string[] = [];
  const ends: SimRunEnd[] = [];
  const published: string[] = [];
  const backs: (BackInPlay | null)[] = [];
  const board = createFreezeBoard(({ activity }) =>
    published.push(activity?.kind ?? "none")
  );
  const freeze = createQueueFreeze({
    control: sim.control,
    game: sim.game,
    openLocalSave: sim.openLocalSave,
    publish: board.setActivity,
    engine: () => engine,
    onBack: (back) => {
      backs.push(back);
      engine.gameIsBack(back);
    },
  });
  const engine = createQueueEngine({
    openRun: (run, options) => openGameRun(sim.adapter, run, options),
    openProbeRun: () => {
      const run = openGameRun(sim.adapter);
      const probe = { look: run.game.look, click: run.game.click };
      return { ...run, probe } as unknown as ReturnType<
        Parameters<typeof createQueueEngine>[0]["openProbeRun"]
      >;
    },
    emit: freeze.queueChanged,
    addNotice: board.addNotice,
    isBlocked: freeze.block.isBlocked,
    onResume: freeze.block.goOnWithAnyone,
    watchRun: freeze.watchRun,
    transcript: {
      begin: ({ scriptId }) => starts.push(scriptId),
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
    /** The Runs that started and ended, by script. */
    starts,
    ends,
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
