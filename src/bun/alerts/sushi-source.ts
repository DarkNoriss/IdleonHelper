// What the Dashboard alerts tell of the Sushi Station (#822, ADR 0120).
import type { SushiSettings } from "@/types/scripts";
import { type SushiSentAt, sushiAlerts } from "../../shared/sushi/alerts";
import type { SushiLook, SushiLookRequest } from "../../shared/sushi/look";
import type { AlertSource } from "./alerts";

export const sushiSource = (deps: {
  openThread: AlertSource<SushiLookRequest, SushiLook>["openThread"];
  /** What the player set on the page, as it is now. */
  settings: () => SushiSettings;
  /** When the Scripts sent their last input, as it is now. */
  sentAt: () => SushiSentAt;
}): AlertSource<SushiLookRequest, SushiLook> => ({
  scriptIds: ["world7.sushiStation.upgrade", "world7.sushiStation.spice"],
  openThread: deps.openThread,
  requestOf: ({ text, now }) => ({
    kind: "look",
    text,
    now,
    reserveHours: deps.settings().reserveHours ?? 0,
  }),
  tell: (look, isShownSince) => {
    const sent = deps.sentAt();
    return {
      alerts: sushiAlerts(look, {
        isShown: (of) => isShownSince(sent[of]),
        settings: deps.settings(),
      }),
      notes: [],
    };
  },
});
