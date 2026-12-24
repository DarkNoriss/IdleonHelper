// The Minehead page's glance, kept off the render (ADR 0014): the page
// paints at once and the glance lands when the worker answers.
import { useEffect, useState } from "react";
import {
  type CurrencyWatch,
  NO_CURRENCY_RATE,
  perHourNow,
  watchCurrency,
} from "./currency-rate";
import type { MineheadGlance } from "./glance";
import { pageGlanceReader } from "./glance-off-thread";

export type GlanceState =
  | { readonly kind: "no-save" }
  /** The Save is being read, for the first time. */
  | { readonly kind: "reading" }
  | { readonly kind: "failed" }
  | { readonly kind: "no-minehead" }
  | {
      readonly kind: "ready";
      readonly glance: MineheadGlance;
      /** A newer Save is being read; the glance is of the one before. */
      readonly newer: boolean;
      /** Mine Currency per hour while the game runs, from two Saves; null while
       *  it is not known. */
      readonly perHour: number | null;
    };

type Read = {
  readonly rawJson: string;
  readonly result: MineheadGlance | null | "failed";
  readonly watch: CurrencyWatch;
};

/** The last Save read, so coming back to the page shows it at once. */
let last: Read | null = null;

export const useGlance = (rawJson: string): GlanceState => {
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
        const seen = last?.watch ?? NO_CURRENCY_RATE;
        const watch =
          result === null || result === "failed"
            ? seen
            : watchCurrency(seen, result.currency);
        last = { rawJson, result, watch };
        setRead(last);
      }
    };
    void pageGlanceReader()
      .ask(rawJson)
      .then(land, (error: unknown) => {
        console.error("Failed to read Minehead from the Save:", error);
        land("failed");
      });
    return () => {
      live = false;
    };
  }, [rawJson]);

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
      : { kind: read.result === null ? "no-minehead" : "failed" };
  }
  return {
    kind: "ready",
    glance: read.result,
    newer,
    perHour: perHourNow(read.watch, read.result.currency.account),
  };
};
