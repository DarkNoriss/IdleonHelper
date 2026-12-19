import { fuelCost } from "@/shared/sushi/optimizer";
// Extra Wind lifts a sushi cooked k Tiers under c needs, over what a Tier-c Cook gets, to match it per unit of fuel.
for (const c of [10, 36, 42]) {
  const row = [1, 2, 3, 4, 6, 8].map((k) => {
    const rel = (2 ** -k * fuelCost(c)) / fuelCost(c - k); // Progress per fuel vs a Tier-c Cook, no lifts
    return `k=${k}: x${rel.toFixed(3)} needs +${(-Math.log2(rel)).toFixed(2)} lifts`;
  });
  console.log(`c*=${c}  ${row.join(" | ")}`);
}
