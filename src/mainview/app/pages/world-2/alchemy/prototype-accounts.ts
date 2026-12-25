// PROTOTYPE (#648), throwaway: three made-up accounts. A private build swaps `late` for a real one (see the README).
import late from "./prototype-late.json";
import type { Account } from "./prototype-model";

const row = (n: number, f: (i: number) => number) => Array.from({ length: 35 }, (_, i) => (i < n ? Math.max(1, Math.round(f(i))) : 0));
const wave = (i: number, c: number) => 0.7 + 0.6 * Math.abs(Math.sin(i * 2.4 + c * 1.7));
const have = (n: number, extra: Record<string, number> = {}): Record<string, number> => new Proxy(extra, { get: (t, k) => t[String(k)] ?? Math.round(n * (0.2 + 1.6 * Math.abs(Math.sin(String(k).length * 3.1 + String(k).charCodeAt(0))))) });

export const LATE = late as unknown as Account;
export const MID: Account = {
  key: "mid", levels: [24, 22, 23, 21].map((n, c) => row(n, (i) => (c === 3 && i === 9 ? 132 : (150 - 5.2 * i) * wave(i, c)))),
  vials: Array.from({ length: 87 }, (_, i) => (i > 52 ? 0 : [44, 47, 49, 51].includes(i) ? 0 : Math.max(1, Math.round(11 - i / 7 + 2 * Math.sin(i * 5))))),
  have: new Proxy({} as Record<string, number>, { get: (_, k) => Math.round(10 ** (2.6 + 4 * Math.abs(Math.sin(String(k).length * 3.1 + String(k).charCodeAt(1) * 1.7)))) }), liquid: [212, 410, 290, 61], cap: [260, 420, 340, 90], perHour: [9, 8, 7, 3], up: [[14, 90, 11, 40], [10, 20, 9, 210], [6, 12, 6, 8], [2, 3, 1, 2]],
  boosts: [[62, 55, 48, 40], [60, 51, 44, 41], [58, 49, 46, 38], [55, 47, 41, 36]], bars: [2.1e6, 2.9e6, 1.1e6, 3.2e5],
  p2w: [[88, 60, 54, 84, 57, 50, 85, 55, 52, 80, 51, 49], [61, 48, 57, 44, 49, 38, 22, 15], [9, 26], [90, 74]], coins: 9e8,
  sigils: Array.from({ length: 24 }, (_, k) => (k < 7 ? [[61e3, 1], [48e3, 1], [31e3, 1], [22e3, 1], [18e3, 1], [9100, 1], [2700, 1]][k]! : k < 12 ? [[3100, 0], [1900, 0], [700, 0], [420, 0], [1240, -1]][k - 7]! : [0, -1])),
  tierOpen: 2, rate: 38, lab: true, posts: [0, 0, 1, 1, 2, 3, 4, 107.1, 100.1, 5],
  disc: [0.3, 0.32, 0.31, 0.34], mult: 2, particles: 61_000, left: 26, aDay: 26, tags: 0, fragments: 14, prisma: "c9,", attempts: [12, 12], hoursToReset: 21,
};
export const YOUNG: Account = {
  key: "young", levels: [8, 7, 7, 6].map((n, c) => row(n, (i) => (42 - 4.6 * i) * wave(i, c))),
  vials: Array.from({ length: 87 }, (_, i) => ([0, 1, 2, 3, 6, 10].includes(i) ? 1 + (i % 3) : 0)), have: have(4200),
  liquid: [31, 12, -1, -1], cap: [40, 25, 0, 0], perHour: [2.4, 1.6, 0, 0], up: [[1, 0, 1, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
  boosts: [[6, 4, 2, 0], [5, 4, 1, 0], [5, 3, 1, 0], [4, 3, 0, 0]], bars: [900, 640, 420, 300],
  p2w: [[8, 3, 2, 6, 2, 1, 5, 2, 1, 4, 1, 1], [3, 1, 1, 0, -1, -1, -1, -1], [1, 2], [2, 0]], coins: 340_000,
  sigils: Array.from({ length: 24 }, () => [0, -1]), tierOpen: 1, rate: 1, lab: false, posts: [0, 1, 2, -1],
  disc: [0.8, 0.82, 0.85, 0.9], mult: 1, particles: 0, left: 0, aDay: 0, tags: 0, fragments: 0, prisma: "", attempts: [4, 4], hoursToReset: 9,
};
