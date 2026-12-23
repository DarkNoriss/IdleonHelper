/** A time of day as the dock shows it, 24 h: "18:53". */
export const clock = (at: number): string => {
  const d = new Date(at);
  return [d.getHours(), d.getMinutes()]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
};
