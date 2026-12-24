/** A time of day as the dock shows it, 24 h: "18:53". */
export const clock = (at: number): string => {
  const d = new Date(at);
  return [d.getHours(), d.getMinutes()]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
};

/** A time that still runs: "03:07". */
export const elapsed = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(total / 60), total % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
};

/** How long something took: "40 s" up to 90 s, then "5 min". */
export const lasted = (ms: number): string =>
  ms <= 90_000
    ? `${Math.round(ms / 1000)} s`
    : `${Math.round(ms / 60_000)} min`;
