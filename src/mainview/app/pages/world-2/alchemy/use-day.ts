// The day's plan, kept off the render (ADR 0014): the page paints from the Save
// at once, and the plan lands when the worker answers. It is asked anew for
// each Save and each change of the settings.
import { useEffect, useState } from "react";
import type { AlchemySettings } from "@/shared/alchemy/settings";
import type { AlchemyData } from "@/types/alchemy";
import type { DayGlance } from "./day-glance";
import { pageDayReader } from "./day-off-thread";

export type DayState =
  | { readonly kind: "planning" }
  | { readonly kind: "failed" }
  | {
      readonly kind: "ready";
      readonly day: DayGlance;
      /** Of the Save or the settings before: a new plan is on its way. */
      readonly older: boolean;
    };

type Answer = {
  readonly alchemy: AlchemyData;
  readonly settings: AlchemySettings;
  readonly day: DayGlance | "failed";
};

/** The last answer, so coming back to the page shows it at once. */
let last: Answer | null = null;

export const useDay = (
  alchemy: AlchemyData | null,
  settings: AlchemySettings
): DayState => {
  const [answer, setAnswer] = useState(last);
  if (alchemy === null && answer !== null) {
    // The next Save may be another account's.
    setAnswer(null);
  }

  useEffect(() => {
    if (alchemy === null) {
      last = null;
      return;
    }
    if (last?.alchemy === alchemy && last.settings === settings) {
      return;
    }
    let live = true;
    const land = (day: Answer["day"]) => {
      if (live) {
        last = { alchemy, settings, day };
        setAnswer(last);
      }
    };
    pageDayReader()
      .ask({ alchemy, settings })
      .then(land, (error: unknown) => {
        console.error("Failed to plan the day of Alchemy:", error);
        land("failed");
      });
    return () => {
      live = false;
    };
  }, [alchemy, settings]);

  if (answer === null) {
    return { kind: "planning" };
  }
  const older = answer.alchemy !== alchemy || answer.settings !== settings;
  if (answer.day === "failed") {
    return { kind: older ? "planning" : "failed" };
  }
  return { kind: "ready", day: answer.day, older };
};
