// The Construction page's glance, kept off the render (ADR 0014): the page
// paints at once and the glance lands when the worker answers.
import { useEffect, useState } from "react";
import type { ConstructionGlance } from "./glance";
import { pageGlanceReader } from "./glance-off-thread";

export type GlanceState =
  | { readonly kind: "no-save" }
  /** The Save is being read, for the first time. */
  | { readonly kind: "reading" }
  | { readonly kind: "failed" }
  | { readonly kind: "no-construction" }
  | {
      readonly kind: "ready";
      readonly glance: ConstructionGlance;
      /** The text of the Save the glance is of. */
      readonly rawJson: string;
      /** A newer Save is being read; the glance is of the one before. */
      readonly newer: boolean;
    };

type Read = {
  readonly rawJson: string;
  readonly trimmedSeen: number | null;
  readonly result: ConstructionGlance | null | "failed";
};

/** The last Save read, so coming back to the page shows it at once. */
let last: Read | null = null;

export const useGlance = (
  rawJson: string,
  trimmedSeen: number | null
): GlanceState => {
  const [read, setRead] = useState<Read | null>(last);

  useEffect(() => {
    if (rawJson === "") {
      // The next Save may be another account's.
      last = null;
      return;
    }
    if (last?.rawJson === rawJson && last.trimmedSeen === trimmedSeen) {
      return;
    }
    let live = true;
    const land = (result: Read["result"]) => {
      if (live) {
        last = { rawJson, trimmedSeen, result };
        setRead(last);
      }
    };
    void pageGlanceReader()
      .ask({ rawJson, trimmedSeen })
      .then(land, (error: unknown) => {
        console.error("Failed to read Construction from the Save:", error);
        land("failed");
      });
    return () => {
      live = false;
    };
  }, [rawJson, trimmedSeen]);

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
      : { kind: read.result === null ? "no-construction" : "failed" };
  }
  return {
    kind: "ready",
    glance: read.result,
    rawJson: read.rawJson,
    newer,
  };
};
