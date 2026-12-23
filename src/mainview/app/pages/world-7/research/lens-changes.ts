// What a Lens plan does to each Observation, for the board and its words.
import type { PlacedLens } from "@/shared/research/rules";
import { OBSERVATIONS } from "@/shared/research/tables";
import type { LensKind } from "@/types/research";
import type { LayoutView } from "./layout-switch";

export type LensMark = {
  kind: LensKind | null;
  change: "stays" | "leaves" | "arrives";
};

/** The Lenses to draw on one Observation: those that stay, leave and arrive. */
export const lensMarks = (
  before: readonly PlacedLens[],
  after: readonly PlacedLens[],
  observation: number,
  view: LayoutView
): LensMark[] => {
  const on = (lenses: readonly PlacedLens[]) =>
    lenses
      .filter((lens) => lens.observation === observation)
      .map(({ kind }) => kind);
  const [now, then] = [on(before), on(after)];
  if (view !== "changes") {
    return (view === "today" ? now : then).map((kind) => ({
      kind,
      change: "stays",
    }));
  }
  const arriving = [...then];
  const marks = now.map((kind): LensMark => {
    const at = arriving.indexOf(kind);
    if (at < 0) {
      return { kind, change: "leaves" };
    }
    arriving.splice(at, 1);
    return { kind, change: "stays" };
  });
  return [
    ...marks,
    ...arriving.map((kind): LensMark => ({ kind, change: "arrives" })),
  ];
};

/** The Observations that get a Lens of a kind they do not have now, by name. */
export const arrivalsOf = (
  before: readonly PlacedLens[],
  after: readonly PlacedLens[],
  kind: LensKind
): string[] =>
  OBSERVATIONS.flatMap(({ name }, o) =>
    lensMarks(before, after, o, "changes").some(
      (mark) => mark.change === "arrives" && mark.kind === kind
    )
      ? [name]
      : []
  );
