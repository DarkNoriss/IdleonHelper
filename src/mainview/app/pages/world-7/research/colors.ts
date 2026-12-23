/** A colour a Grid shape, by number, after the names the game gives them. */
const SHAPE_COLORS = [
  "#c07be8",
  "#6f9bf0",
  "#7ccf6a",
  "#4fd0dc",
  "#e0b04a",
  "#e8915a",
  "#b5586a",
  "#d8dce6",
  "#ec8fc0",
  "#8f86a8",
] as const;

export const shapeColor = (shape: number): string =>
  SHAPE_COLORS[shape] ?? "var(--border)";
