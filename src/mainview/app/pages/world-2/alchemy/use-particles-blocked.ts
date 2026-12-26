// Why not one of the day's Particle upgrades can be used, kept off the render
// (ADR 0014): the tile shows its count at once and the reason joins it.
import { useEffect, useState } from "react";
import {
  type ParticlesBlockedBy,
  particleStockOf,
} from "@/shared/alchemy/particle-upgrades";
import {
  type AlchemySettings,
  settingsOf,
  wishesOf,
} from "@/shared/alchemy/settings";
import { useUiPrefsStore } from "@/store/ui-prefs";
import type { AlchemyData } from "@/types/alchemy";
import type { CountSeen } from "@/types/scripts";
import {
  type BlockedJob,
  dashboardBlockedReader,
} from "./particles-blocked-off-thread";
import { withUpgradesSeen } from "./seen-in-game";

type Answer = {
  readonly alchemy: AlchemyData;
  readonly left: number | null;
  readonly settings: AlchemySettings;
  readonly blockedBy: ParticlesBlockedBy | null;
};

/** The last answer, so coming back to the dashboard shows it at once. */
let last: Answer | null = null;

/** The count is the newest one, as on the tile. What pays for the upgrades is
 *  the Save's, which can be minutes older. */
export const blockedJobOf = (
  alchemy: AlchemyData,
  left: number | null,
  settings: AlchemySettings
): BlockedJob => ({
  stock: particleStockOf({ ...alchemy, particleUpgradesLeft: left }),
  wishes: wishesOf(settingsOf(settings)),
});

/** "unknown" until the answer for this Save, what the Script saw since and the
 *  Alchemy page's settings is there. */
export const useParticlesBlocked = (
  alchemy: AlchemyData | null,
  savedAt: number | null = null,
  seen: CountSeen | null = null
): ParticlesBlockedBy | null => {
  const settings = useUiPrefsStore((s) => s.alchemyAuto);
  const [answer, setAnswer] = useState(last);
  const left =
    alchemy && withUpgradesSeen(alchemy, savedAt, seen).particleUpgradesLeft;

  useEffect(() => {
    if (
      alchemy === null ||
      (last?.alchemy === alchemy &&
        last.left === left &&
        last.settings === settings)
    ) {
      return;
    }
    let live = true;
    dashboardBlockedReader()
      .ask(blockedJobOf(alchemy, left, settings))
      .then(
        (blockedBy) => {
          if (live) {
            last = { alchemy, left, settings, blockedBy };
            setAnswer(last);
          }
        },
        (error: unknown) => {
          console.error("Failed to weigh the Particle upgrades:", error);
        }
      );
    return () => {
      live = false;
    };
  }, [alchemy, left, settings]);

  return alchemy !== null &&
    answer?.alchemy === alchemy &&
    answer.left === left &&
    answer.settings === settings
    ? answer.blockedBy
    : "unknown";
};
