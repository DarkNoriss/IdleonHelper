// The Cog board by the formulas of #463, for the measurements of #468.
// Reads a Save in the game's runtime shape (CogMap, CogOrder, FlagUnlock ...).
export type Cog = {
  a?: number;
  b?: number;
  c?: number;
  d?: number;
  e?: number;
  f?: number;
  g?: number;
  h?: string;
};
type Off = [number, number][];
const SHAPES: Record<string, Off> = {
  adjacent: [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ],
  diagonal: [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ],
  left: [
    [-1, 0],
    [-2, 0],
    [-1, 1],
    [-1, -1],
    [-2, 1],
    [-2, -1],
  ],
  right: [
    [1, 0],
    [2, 0],
    [1, 1],
    [1, -1],
    [2, 1],
    [2, -1],
  ],
  up: [
    [0, -1],
    [0, -2],
    [-1, -1],
    [1, -1],
    [-1, -2],
    [1, -2],
  ],
  down: [
    [0, 1],
    [0, 2],
    [1, 1],
    [-1, 1],
    [1, 2],
    [-1, 2],
  ],
  corners: [
    [2, 2],
    [2, -2],
    [-2, 2],
    [-2, -2],
  ],
  around: [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
    [0, 2],
    [0, -2],
    [2, 0],
    [-2, 0],
  ],
};
export const hits = (h: string | undefined, p: number, q: number): boolean => {
  if (!h || p === q) return false;
  const x = p % 12,
    y = (p / 12) | 0,
    X = q % 12,
    Y = (q / 12) | 0;
  if (h === "everything") return true;
  if (h === "row") return y === Y;
  if (h === "column") return x === X;
  return (SHAPES[h] ?? []).some(([a, b]) => x + a === X && y + b === Y);
};
export const smallPct = (
  name: string
): { kind: "c" | "a" | "b"; pct: number } | null => {
  if (!name.startsWith("CogSm")) return null;
  const n = Number(name.slice(6)),
    k = name[5];
  const base = (25 + 25 * n * n) * (1 + n / 5);
  return {
    kind: k === "_" ? "c" : k === "a" ? "a" : "b",
    pct: Math.round(base * (k === "_" ? 2 : k === "a" ? 4 : 1)),
  };
};
export const loadSave = async (file: string) => {
  const d = JSON.parse(await Bun.file(file).text());
  return {
    O: d.CogOrder as string[],
    M: d.CogMap as Cog[],
    U: d.FlagUnlock as number[],
    P: d.FlagsPlaced as number[],
    gem: d.GemItemsPurchased as number[],
  };
};
export type Save = Awaited<ReturnType<typeof loadSave>>;
export type Rates = { build: number; exp: number; flaggy: number };
export type Model = ReturnType<typeof makeModel>;
/** items: every Cog that is not a Small cog, by its place in the Save. */
export const makeModel = (s: Save) => {
  const isP = (i: number) => s.O[i]!.startsWith("Player");
  let D = 0;
  for (let i = 0; i < 96; i++) D += s.M[i]!.d ?? 0;
  const baseB = new Map<number, number>();
  for (let q = 0; q < 108; q++) {
    if (!isP(q)) continue;
    let F = 0;
    if (q < 96)
      for (let i = 0; i < 96; i++)
        if (hits(s.M[i]!.h, i, q)) F += s.M[i]!.f ?? 0;
    baseB.set(q, s.M[q]!.b! / (1 + F / 100) / (1 + D / 100));
  }
  const gem = 1 + 0.5 * (s.gem[118] ?? 0);
  /** at[0..95] is the board, at[96..107] the makers; a value is an item (its place in the Save) or -1. */
  const rates = (at: ArrayLike<number>): Rates => {
    let build = 0,
      flaggy = 0,
      exp = 0,
      dd = 0;
    for (let q = 0; q < 96; q++) {
      const it = at[q]!;
      if (it < 0) continue;
      let E = 0,
        F = 0,
        G = 0;
      for (let p = 0; p < 96; p++) {
        const o = at[p]!;
        if (o < 0) continue;
        const c = s.M[o]!;
        if (c.h && hits(c.h, p, q)) {
          E += c.e ?? 0;
          F += c.f ?? 0;
          G += c.g ?? 0;
        }
      }
      const c = s.M[it]!;
      build += (c.a ?? 0) * (1 + E / 100);
      flaggy += (c.c ?? 0) * (1 + G / 100);
      dd += c.d ?? 0;
      if (isP(it)) exp += baseB.get(it)! * (1 + F / 100);
    }
    for (let q = 96; q < 108; q++) if (at[q]! >= 0) exp += baseB.get(at[q]!)!;
    return { build, flaggy: flaggy * gem, exp: exp * (1 + dd / 100) };
  };
  const now = new Int32Array(228);
  for (let i = 0; i < 228; i++)
    now[i] = s.O[i] === "Blank" ? -1 : s.O[i]!.startsWith("CogSm") ? -2 : i;
  return { s, isP, baseB, rates, now, D };
};
export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
