/** A day and a time as the pages write them: "Mon, 28 Dec, 19:55". */
export const whenText = (at: number): string =>
  new Date(at).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
