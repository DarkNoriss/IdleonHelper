// What a Script saw on Minehead's tabs, laid over what the Save says (#569):
// the measured numbers, and the daily tries until a newer Save shows them.
import { triesLeftNow } from "@/shared/minehead/due";
import {
  baseDamageWith,
  mineCurrencyPerHourWith,
  opponentHp,
} from "@/shared/minehead/rules";
import type { MineheadState } from "@/types/scripts";
import type { MineheadGlance } from "./glance";

export type Seen = {
  glance: MineheadGlance;
  /** With the Save's upgrades; null while it is not measured. */
  baseDamage: number | null;
  /** Epoch ms; null with nothing measured. */
  measuredAt: number | null;
  perHour: number | null;
  /** Where `perHour` is from. */
  rateFrom: "game" | "saves";
  /** Epoch ms the daily tries were seen; null when they are the Save's. */
  triesSeenAt: number | null;
};

const withServerHp = (
  glance: MineheadGlance,
  serverHp: number
): MineheadGlance => {
  const { next, planning } = glance;
  if (next === null || next === "all-beaten" || !next.hpAssumed) {
    return glance;
  }
  const hp = opponentHp(next.place - 1, serverHp);
  return {
    ...glance,
    next: { ...next, hp, hpAssumed: false },
    planning: planning.kind === "possible" ? { ...planning, hp } : planning,
  };
};

const withServerCost = (
  glance: MineheadGlance,
  costServerValue: number
): MineheadGlance => {
  const { planning } = glance;
  return planning.kind === "possible"
    ? {
        ...glance,
        planning: {
          ...planning,
          input: { ...planning.input, costServerValue },
        },
      }
    : glance;
};

/** @param perHourOfSaves - Mine Currency per hour, from two Saves. */
export const withSeen = (
  saved: MineheadGlance,
  perHourOfSaves: number | null,
  {
    measured,
    triesSeen,
  }: Partial<Pick<MineheadState, "measured" | "triesSeen">>
): Seen => {
  const { account } = saved.currency;
  const baseDamage =
    measured == null
      ? null
      : baseDamageWith(measured.baseDamage, measured.account, account);
  const seenRate =
    measured?.currencyPerHour == null
      ? null
      : mineCurrencyPerHourWith(
          measured.currencyPerHour,
          measured.account,
          account
        );
  const priced =
    measured?.serverCost == null
      ? saved
      : withServerCost(saved, measured.serverCost);
  const glance =
    measured?.serverHp == null
      ? priced
      : withServerHp(priced, measured.serverHp);
  return {
    glance:
      triesSeen == null
        ? glance
        : { ...glance, triesLeft: triesLeftNow(glance.triesLeft, triesSeen) },
    baseDamage,
    measuredAt: baseDamage === null ? null : measured!.seenAt,
    perHour: seenRate ?? perHourOfSaves,
    rateFrom: seenRate === null ? "saves" : "game",
    triesSeenAt: triesSeen?.seenAt ?? null,
  };
};
