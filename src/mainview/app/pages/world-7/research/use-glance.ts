// The Research page's glance, kept off the render (ADR 0014): the page paints
// at once and the glance lands when the worker answers.
import { useEffect, useState } from "react";
import type { ResearchGlance } from "./glance";
import { pageGlanceReader } from "./glance-off-thread";
import { NO_RATE, type RateWatch, watchRate } from "./measured-rate";

export type GlanceState =
  | { readonly kind: "no-save" }
  /** The Save is being read, for the first time. */
  | { readonly kind: "reading" }
  | { readonly kind: "failed" }
  | { readonly kind: "no-research" }
  | {
      readonly kind: "ready";
      readonly glance: ResearchGlance;
      /** A newer Save is being read; the glance is of the one before. */
      readonly newer: boolean;
      /** The Save of the glance is one kept from before, not the server's. */
      readonly isKept: boolean;
      readonly rate: RateWatch;
    };

type Read = {
  readonly rawJson: string;
  readonly result: ResearchGlance | null | "failed";
  readonly rate: RateWatch;
  readonly isKept: boolean;
};

/** The last Save read, so coming back to the page shows it at once. */
let last: Read | null = null;

export const useGlance = (rawJson: string, isKept: boolean): GlanceState => {
  const [read, setRead] = useState<Read | null>(last);

  useEffect(() => {
    if (rawJson === "") {
      // The next Save may be another account's.
      last = null;
      return;
    }
    if (last?.rawJson === rawJson) {
      return;
    }
    let live = true;
    const land = (result: Read["result"]) => {
      if (live) {
        const seen = last?.rate ?? NO_RATE;
        const saved = typeof result === "object" ? result?.saved : null;
        last = {
          rawJson,
          isKept,
          result,
          rate: saved ? watchRate(seen, saved) : seen,
        };
        setRead(last);
      }
    };
    void pageGlanceReader()
      .ask(rawJson)
      .then(land, (error: unknown) => {
        console.error("Failed to read Research from the Save:", error);
        land("failed");
      });
    return () => {
      live = false;
    };
  }, [rawJson, isKept]);

  if (rawJson === "") {
    return { kind: "no-save" };
  }
  if (read === null) {
    return { kind: "reading" };
  }
  const newer = read.rawJson !== rawJson;
  if (read.result === null || read.result === "failed") {
    return newer
      ? { kind: "reading" }
      : { kind: read.result === null ? "no-research" : "failed" };
  }
  return {
    kind: "ready",
    glance: read.result,
    newer,
    // The view's own word is of the newest Save. It can come after the Save.
    isKept: newer ? read.isKept : isKept,
    rate: read.rate,
  };
};
