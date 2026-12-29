// What the Dashboard alerts tell of Research (#791, #792, ADR 0113).
import {
  isLayoutRaised,
  researchAlerts,
  researchNotes,
  type SentAt,
} from "../../shared/research/alerts";
import type {
  ResearchLook,
  ResearchLookRequest,
  ResearchSeen,
} from "../../shared/research/look";
import type { AlertSource } from "./alerts";

export const researchSource = (deps: {
  openThread: AlertSource<ResearchLookRequest, ResearchLook>["openThread"];
  /** What the Scripts saw, as it is now. */
  seen: () => ResearchSeen;
  /** When the Scripts sent their last input, as it is now. */
  sentAt: () => SentAt;
}): AlertSource<ResearchLookRequest, ResearchLook> => {
  /** The character the layout alert was raised for; it is up until its gain is
   *  small. Not kept over an app start. */
  let layoutStandsFor: number | null = null;
  return {
    scriptIds: ["world7.research.research"],
    openThread: deps.openThread,
    requestOf: (save) => ({ job: "look", ...save, seen: deps.seen() }),
    tell: (look, isShownSince) => {
      const sent = deps.sentAt();
      const isShown = (of: keyof SentAt): boolean => isShownSince(sent[of]);
      // A Save from before the last move says nothing of the layout now.
      if (isShown("layout")) {
        const stood =
          layoutStandsFor !== null && layoutStandsFor === look.character;
        layoutStandsFor = isLayoutRaised(look, stood) ? look.character : null;
      }
      return {
        alerts: researchAlerts(look, {
          isShown,
          layoutStands: layoutStandsFor !== null,
        }),
        // A Lens may have been moved since, as the layout.
        notes: isShown("layout") ? researchNotes(look) : [],
      };
    },
    forget: () => {
      layoutStandsFor = null;
    },
  };
};
