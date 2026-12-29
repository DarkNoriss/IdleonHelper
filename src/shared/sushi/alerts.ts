/**
 * The Dashboard alerts of the Sushi Station (#822, ADR 0120), from a look at the
 * Save. Pure and cheap: the main process may ask it at any time. There is none
 * for Cook: the fuel is at its cap almost always.
 */
import type { SushiSettings } from "@/types/scripts";
import type { DashboardAlert } from "../dashboard-alerts";
import type { SushiLook } from "./look";
import { type ShakerKind, shakerName } from "./shakers";

/** When the last input was sent that each alert's Run sends; 0 for none. */
export type SushiSentAt = Readonly<Record<"upgrade" | ShakerKind, number>>;

/** What the button of a Shaker says on the Sushi Station's page. */
export const spiceLabel = (kind: ShakerKind): string => `use ${kind}`;

export const sushiAlerts = (
  { upgrade, spices }: SushiLook,
  {
    isShown,
    settings,
  }: {
    /** Whether the Save shows all that the Run of an alert sent. */
    isShown: (of: keyof SushiSentAt) => boolean;
    /** The player's, for the Runs: the reserve, and the Cook tier of a fill. */
    settings: SushiSettings;
  }
): DashboardAlert[] => [
  ...(upgrade !== null && isShown("upgrade")
    ? [
        {
          id: "sushi.upgrade",
          title: "Sushi Station upgrade to buy",
          text: `${upgrade.reason}. Start "upgrade".`,
          page: "world7/sushi-station",
          runs: [{ scriptId: "world7.sushiStation.upgrade", args: [settings] }],
        } satisfies DashboardAlert,
      ]
    : []),
  ...spices.flatMap(({ kind, reason, bucks }) =>
    isShown(kind)
      ? [
          {
            id: `sushi.${kind}`,
            title: `${shakerName(kind)} Shaker to use`,
            text: `${reason}${bucks === null ? "" : `; about ${bucks.toExponential(2)} bucks`}. Start "${spiceLabel(kind)}".`,
            page: "world7/sushi-station",
            runs: [
              { scriptId: "world7.sushiStation.spice", args: [kind, settings] },
            ],
          } satisfies DashboardAlert,
        ]
      : []
  ),
];
