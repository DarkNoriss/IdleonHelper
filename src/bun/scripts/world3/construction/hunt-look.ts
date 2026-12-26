// What the Cog hunt has worked out for a round, as plain data for its worker
// (#668, ADR 0083): the look of Construction Auto, and, when there is something
// to trash, what the plan of every Cog board goal would let go.

import type { CogBoardGoal } from "../../../../shared/construction/goal";
import type { HuntList } from "../../../../shared/construction/hunt";
import { planCogs } from "../../../../shared/construction/plan";
import { EMPTY } from "../../../../shared/construction/rules";
import { trashable } from "../../../../shared/construction/trash-list";
import { accountOf, type Look, lookJob, type LookRequest } from "./auto-look";

export type HuntLookRequest = Omit<LookRequest, "ask" | "now"> & {
  ask: "hunt";
};

export type HuntLook = Look & {
  /** The Surplus Cogs without the Small cogs, which the hunt never trashes:
   *  one list per goal, the player's first. None without a plan; only the first
   *  when that one is empty. */
  lists: HuntList[];
};

const GOALS: readonly CogBoardGoal[] = ["auto", "flags", "build", "exp"];

export const huntLookJob = (request: HuntLookRequest): HuntLook => {
  // It places no Flags, so it counts on no Cog slot that is still locked.
  const look = lookJob({ ...request, ask: "look", now: null });
  const { goal, layout, save, steps, switches } = request;
  const { plan } = look;
  if (plan === null || "failed" in plan || layout === null) {
    return { ...look, lists: [] };
  }
  const account = accountOf(request);
  const listOf = (of: CogBoardGoal, places: readonly number[]): HuntList => ({
    goal: of,
    places: places.filter((place) => {
      const id = account.layout[place]!;
      return id !== EMPTY && !account.cogs[id]?.small;
    }),
  });
  const own = listOf(goal, plan.trashable);
  if (own.places.length === 0) {
    return { ...look, lists: [own] };
  }
  // One that cannot be planned throws, and then nothing is trashed.
  const others = GOALS.filter((other) => other !== goal).map((other) =>
    listOf(
      other,
      trashable(
        save,
        account,
        planCogs(save, other, {
          account,
          layout,
          steps,
          flagsStay: !switches.flags,
        }).used
      )
    )
  );
  return { ...look, lists: [own, ...others] };
};
