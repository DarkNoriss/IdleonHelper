// The Research page's glance from Save to Save: the last one stays on show
// while a newer Save is read, and says of itself whether its Save is a kept one.
import type { ResearchGlance } from "./glance";
import type { GlanceReader } from "./glance-off-thread";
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
  /** As the view last said while this Save was the newest. */
  readonly isKept: boolean;
};

/** What to show for the newest Save, `""` for none. */
export const glanceStateFor = (
  read: Read | null,
  rawJson: string,
  isKept: boolean
): GlanceState => {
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
    isKept: newer ? read.isKept : isKept,
    rate: read.rate,
  };
};

export const createGlanceKeeper = (reader: () => Pick<GlanceReader, "ask">) => {
  /** The last Save read, so coming back to the page shows it at once. */
  let last: Read | null = null;
  let onItsWay: { readonly rawJson: string; isKept: boolean } | null = null;
  const listeners = new Set<() => void>();

  const set = (read: Read | null): void => {
    if (read !== last) {
      last = read;
      for (const listener of listeners) {
        listener();
      }
    }
  };

  return {
    last: () => last,
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Reads the newest Save, unless it is read or being read. */
    want: (rawJson: string, isKept: boolean): void => {
      if (onItsWay?.rawJson === rawJson) {
        onItsWay.isKept = isKept;
        return;
      }
      onItsWay = null;
      if (rawJson === "") {
        // The next Save may be another account's.
        set(null);
        return;
      }
      if (last?.rawJson === rawJson) {
        // The view can learn after the Save that it is the server's.
        set(last.isKept === isKept ? last : { ...last, isKept });
        return;
      }
      const mine = { rawJson, isKept };
      onItsWay = mine;
      const land = (result: Read["result"]) => {
        if (onItsWay === mine) {
          onItsWay = null;
          const seen = last?.rate ?? NO_RATE;
          const saved = typeof result === "object" ? result?.saved : null;
          const rate = saved ? watchRate(seen, saved) : seen;
          set({ ...mine, result, rate });
        }
      };
      void reader()
        .ask(rawJson)
        .then(land, (error: unknown) => {
          console.error("Failed to read Research from the Save:", error);
          land("failed");
        });
    },
    /** Nobody waits for the glance on its way any more. */
    leave: (): void => {
      onItsWay = null;
    },
  };
};
