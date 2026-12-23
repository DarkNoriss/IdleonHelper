// The Side columns of a Save: Flags, prices, Small cogs, rates. bun state.ts <save>
import { loadSave, makeModel, smallPct } from "./model";
export const price = (n: number) =>
  5e6 * (1 + Math.min(9, 9 * n) + Math.max(0, 10 * (n - 1))) * 4 ** n;
if (import.meta.main) {
  const s = await loadSave(process.argv[2]!),
    m = makeModel(s),
    r = m.rates(m.now);
  console.log(
    "board locked",
    s.U.slice(0, 96).filter((x) => x !== -11).length,
    "flags",
    s.P.slice(0, 4),
    "rates",
    r
  );
  for (let n = 0; n < 24; n++) {
    const u = s.U[96 + n]!,
      x = smallPct(s.O[228 + n]!);
    console.log(
      n + 1,
      "price",
      price(n).toExponential(3),
      u === -11
        ? "open"
        : "progress " +
            u.toExponential(4) +
            " hours at full rate from zero " +
            (price(n) / r.flaggy).toFixed(1) +
            " left " +
            ((price(n) - u) / r.flaggy).toFixed(1),
      s.O[228 + n],
      x?.pct ?? ""
    );
  }
  const spare: string[] = [];
  for (let i = 108; i < 228; i++)
    if (s.O[i]!.startsWith("CogSm")) spare.push(s.O[i]!);
  console.log("spare small", spare.sort().join(" "));
  for (let i = 0; i < 108; i++)
    if (m.isP(i)) console.log("player at", i, s.M[i]);
}
