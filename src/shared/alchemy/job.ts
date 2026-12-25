/** How one job of Alchemy Auto stands, but for its steps. */
export type JobState<Because extends string> = {
  /** "todo" has steps. The others have none, and say why in `because`. */
  state: "todo" | "done" | "notUnlocked" | "nothingToDo" | "unknown";
  because: Because | null;
};
