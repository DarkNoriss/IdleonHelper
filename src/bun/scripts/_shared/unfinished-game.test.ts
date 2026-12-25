import { describe, expect, test } from "bun:test";
import { LIVE, LIVE_BASE_DAMAGE } from "@/shared/minehead/testing/kits";
import { createMineheadSim } from "../world7/minehead/testing/minehead-sim";
import { refuseInGame, UnfinishedGameStands } from "./unfinished-game";

const onSim = () => {
  const sim = createMineheadSim({
    kit: LIVE,
    grid: { columns: 7, rows: 4 },
    baseDamage: LIVE_BASE_DAMAGE,
  });
  const saw: boolean[] = [];
  return { sim, saw, refuse: () => refuseInGame(sim, (s) => saw.push(s)) };
};

describe("a Script that clears the screen", () => {
  test("goes on when no Minehead game stands", async () => {
    const { sim, saw, refuse } = onSim();
    sim.showTown();
    await refuse();
    expect(saw).toEqual([false]);
  });

  test("ends without input when one stands, and says why", async () => {
    const { sim, saw, refuse } = onSim();
    await expect(refuse()).rejects.toThrow(
      "an unfinished Minehead game stands"
    );
    expect(saw).toEqual([true]);
    expect(sim.sent).toEqual([]);
  });

  test("never takes 'cannot tell' for 'none'", async () => {
    const { sim, saw, refuse } = onSim();
    sim.showLava();
    const refused = await refuse().catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(UnfinishedGameStands);
    expect((refused as UnfinishedGameStands).isSure).toBe(false);
    expect(saw).toEqual([]);
    expect(sim.sent).toEqual([]);
  });

  test("asks again while the screen opens or closes", async () => {
    const { sim, saw, refuse } = onSim();
    sim.showLava();
    let asked = 0;
    sim.watch(() => {
      if (++asked === 10) {
        sim.showTown();
      }
    });
    await refuse();
    expect(saw).toEqual([false]);
  });
});
