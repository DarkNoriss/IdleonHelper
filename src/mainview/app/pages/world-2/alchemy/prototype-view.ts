// PROTOTYPE (#648), throwaway: what the Alchemy page says, by situation. Every sentence is made from the plan.
import { LATE, MID, YOUNG } from "./prototype-accounts";
import { type Account, CAULDRONS, gain, num, type Plan, pct, plan, s, SETTINGS, type Settings, short, span, nextTier, SIGILS, TIERS } from "./prototype-model";

export type JobKey = "posts" | "coins" | "prisma" | "particles" | "cauldrons" | "liquids" | "vials" | "bubbles" | "attempts";
export const JOBS: { key: JobKey; title: string }[] = [{ key: "posts", title: "Sigils and posts" }, { key: "coins", title: "Pay 2 Win" }, { key: "prisma", title: "Prisma bubbles" }, { key: "particles", title: "Particle upgrades" }, { key: "cauldrons", title: "Cauldrons" }, { key: "liquids", title: "Liquids" }, { key: "vials", title: "Vial levels" }, { key: "bubbles", title: "Normal upgrades" }, { key: "attempts", title: "Vial attempts" }];
export type Say = { due: boolean; now: string; reason: string; gain?: string; gainNote?: string; blocked?: string; warn?: string };
export type Situation = { key: string; label: string; made: string; a: Account; auto: boolean; planning?: boolean; back: string; notes: string[] };

const list = (x: string[], most = 3) => (x.length <= most ? x.join(", ") : `${x.slice(0, most).join(", ")} and ${x.length - most} more`);
const no = (now: string, reason: string, blocked = "nothing to do"): Say => ({ due: false, now, reason, blocked });

export function say(x: Situation, p: Plan, set: Settings): Record<JobKey, Say> {
  const { a } = x, wait = no("planning…", "a moment: the page shows the Save until then", "planning"), makes = Math.floor(a.fragments / 10), next = p.makes[0];
  const rises = p.sigils.filter((g) => g.rises), first = p.charging[0], ups = p.vials.filter((v) => v.to > v.lv), missing = p.vials.filter((v) => v.lv > 0 && v.lv < 13 && v.have < v.need), fresh = p.vials.filter((v) => v.lv === 0 && v.have > 0);
  const clicks = p.clicks.filter((c) => c.to > c.lv), work = p.boosts.filter((b) => !b.done && b.bars >= 1), top = [...p.picks].sort((m, n) => n.times - m.times)[0], rolls = a.attempts[0]! * (a.p2w[2]![1]! > 5 ? 1.17 : 1);
  const jobs: Record<JobKey, Say> = {
    posts: !a.lab && p.moves === 0 ? no("Every character is at its best post", "No sigil charges: the lab bonus Sigils of Olden Alchemy is not connected") : rises.length + p.moves === 0 ? no("Every character is at its best post", first?.hours ? `${first.name} ${nextTier(first.tier)} in about ${span(first.hours)}` : "nothing charges")
      : { due: true, now: [rises.length ? `${rises.map((g) => g.name).join(", ")} rises to ${TIERS[rises[0]!.tier]}` : "", p.moves ? `Move ${s(p.moves, "character")}` : ""].filter(Boolean).join(", then: ").replace("then: Move", "then move"), reason: first?.hours ? `up to 4 on the sigil quickest to its next tier: ${first.name} ${nextTier(first.tier)} in about ${span(first.hours)}` : "one to each cauldron that is not done. No sigil charges without the lab bonus", gain: "free", gainNote: "can be undone" },
    coins: p.bought.length === 0 ? no(p.nextCoin ? "Today's coins are spent" : "Everything with a cap is full", p.nextCoin ? `next: ${p.nextCoin.label} ${p.nextCoin.lv + 1} for ${short(p.nextCoin.p)}` : "a new Player level comes with each Alchemy level, for next to nothing")
      : { due: true, now: `Buy ${s(p.bought.reduce((n, [, [f, t]]) => n + t - f, 0), "level")} of ${s(p.bought.length, "upgrade")}`, reason: `the cheapest next level first, within ${pct(set.coinShare)} of the coins a day`, gain: short(p.coinsSpent), gainNote: `of ${short(p.coinsFree)} coins today`, warn: "cannot be undone" },
    prisma: !next ? no("The Prisma order is used up", "the fragments are kept") : makes === 0 ? no(`Next: ${next.name}`, `${num(a.fragments)} of 10 prisma fragments`, "10 fragments needed")
      : { due: true, now: `Make ${s(Math.min(makes, p.makes.length), "prisma bubble")}: ${list(p.makes.slice(0, makes).map((m) => m.name))}`, reason: `${num(a.fragments)} fragments, 10 each. Only from your Prisma order`, gain: `x${a.mult.toFixed(1)}`, gainNote: "its bonus", warn: "can never be undone" },
    particles: a.aDay === 0 ? no("Not unlocked", "Particle upgrades come with the atom Boron") : a.left === 0 ? no("All used today", `${a.aDay} new ones at the reset, in about ${span(a.hoursToReset)}`, "none left today")
      : { due: p.used > 0, now: `Use ${p.left ? `${p.used} of ` : ""}${a.left}: ${list(p.picks.map((k) => `${k.name} +${Math.round(k.to - k.from)}`))}`, reason: p.left ? `${p.left} stay unused: ${p.stop}. It tries again later today` : `${short(p.particles)} of ${short(a.particles)} particles${p.gaveWay ? ". Dear bubbles gave way, so that all get used" : ""}. Unused ones are lost at the reset`, gain: top && gain(top.times), gainNote: top?.name, warn: "cannot be undone" },
    cauldrons: p.boosts.every((b) => b.done) ? no("All four cauldrons are done", "every bubble found, every Boost at 170") : work.length === 0 ? no("No bar is full yet", p.boosts.map((b) => `${CAULDRONS[b.c]} ${pct(b.bars)}`).join(" · ")) : { due: true, now: work.map((b) => `${CAULDRONS[b.c]}: ${b.what}`).join(" · "), reason: "a Boost while a level costs at most 3% of the next bubble, else a new bubble" },
    liquids: clicks.length === 0 ? no("No stored progress pays for a level", a.liquid.map((l, i) => (l < 0 ? "" : `liquid ${i + 1} ${pct(Math.min(1, l / a.cap[i]!))} full`)).filter(Boolean).join(" · ")) : { due: true, now: `${s(clicks.reduce((n, c) => n + c.to - c.lv, 0), "level")} wait for ${s(clicks.length, "click")}`, reason: `paid already by liquid that ran over: ${list(clicks.map((c) => `liquid ${c.l + 1} ${c.u} +${c.to - c.lv}`))}`, gain: `${clicks.length} liquid`, gainNote: "in all" },
    vials: ups.length ? { due: true, now: `Buy ${s(ups.reduce((n, v) => n + v.to - v.lv, 0), "level")}: ${list(ups.map((v) => `${v.n} ${v.lv} → ${v.to}`))}`, reason: "every level that can be paid, up to 13. What you keep of an item stays", warn: "cannot be undone" } : no("No level can be paid", missing.length ? `closest: ${list(closest(missing).map((v) => `${v.n}, ${pct(v.have / v.need)} of its ${v.itemName}`), 2)}` : "all at 13"),
    bubbles: a.liquid[2]! < 0 ? no("Not unlocked", "Bargain Tags need liquid 3 (Alchemy level 35). Without the 90% discount nothing is bought") : p.normal.length === 0 ? no("No bubble qualifies", p.blocked[0] ? `${p.blocked[0].name} ${p.blocked[0].why}` : "only at 90% off and then under 100M. The rest are for Particle upgrades, or done")
      : { due: true, now: `Buy ${s(p.normal.length, "upgrade")}: ${list(p.normal.map((n) => `${n.name} ${n.from}`))}`, reason: `each at 90% off, with 8 Bargain Tags first: ${num(p.normal.reduce((n, k) => n + k.tags, 0))} of liquid 2 and 3 in all`, gain: gain(Math.max(...p.normal.map((n) => n.times))), gainNote: "the best one", warn: "cannot be undone" },
    attempts: a.attempts[0] === 0 ? no("No attempt left today", "new ones at the reset") : fresh.length === 0 ? no("No item of a missing vial held", `missing: ${list(p.vials.filter((v) => v.lv === 0).map((v) => `${v.n} (${v.itemName})`), 2) || "none"}`) : { due: true, now: `Drop ${fresh[0]!.itemName} for ${fresh[0]!.n}`, reason: `${a.attempts[0]} attempts today, one item a drop. In the World 2 town, so the character leaves its map and comes back`, gain: `about ${pct(1 - 0.98 ** rolls)}`, gainNote: "to find it today" },
  };
  return x.planning ? (Object.fromEntries(JOBS.map(({ key }) => [key, wait])) as Record<JobKey, Say>) : jobs;
}
export const closest = (v: Plan["vials"]) => [...v].sort((x, y) => y.have / y.need - x.have / x.need);

const done = plan(LATE, SETTINGS);
const after: Account = { ...LATE, left: 0, attempts: [0, 18], particles: LATE.particles - done.particles, levels: LATE.levels.map((r, c) => r.map((lv, i) => Math.round(done.picks.find((k) => k.id === `${c}-${i}`)?.to ?? lv))), vials: done.vials.map((v) => v.to), up: LATE.up.map(([c, , r]) => [c!, 0, r!, 0]), posts: done.posts.map((q) => 100.1 + SIGILS.findIndex(([n]) => n === q.to)), hoursToReset: LATE.hoursToReset - 0.4 };
export const SITUATIONS: Situation[] = [
  { key: "late", label: "late account, right after the reset", made: "", a: LATE, auto: true, back: "it starts now, as a new Game day began", notes: [] },
  { key: "quiet", label: "late account, the day's work done", made: "", a: after, auto: true, back: "in about 4 h, or earlier for a full sigil", notes: [] },
  { key: "mid", label: "account in World 5", made: "made up", a: MID, auto: true, back: "it starts now, as a new Game day began", notes: [] },
  { key: "short", label: "account in World 5, particles run short", made: "made up", a: { ...MID, particles: 9_000 }, auto: true, back: "in about 2 h, when a quarter of what is left can be paid", notes: ["Stronk Tools is left out until the next Game day: its price on the screen was not the one worked out. Nothing was bought there"] },
  { key: "young", label: "young account", made: "made up", a: YOUNG, auto: false, back: "Alchemy Auto is off", notes: [] },
  { key: "planning", label: "still planning", made: "", a: LATE, auto: true, planning: true, back: "after the plan", notes: [] },
];
export const PAST = [
  { at: "today, 07:12", why: "a Game day began", end: "done", what: ["Particle upgrades: 26 of 26 used. Laaarrrryyyy 118 → 132 (+6%), Slabo Critterbug 71 → 80 (+4%)", "Vials: Tail Time 7 → 8", "Pay 2 Win: 9 levels for 540M coins", "Posts: Pumped Kicks rose to Jade, 2 characters moved"] },
  { at: "yesterday, 19:40", why: "4 h after the last one", end: "done", what: ["Liquids: Rate of liquid 2, 1 level", "Cauldrons: Speed of Power 61 → 62"] },
  { at: "yesterday, 07:10", why: "a Game day began", end: "one job failed", what: ["Particle upgrades: 22 of 26 used, 4 lost: too few particles", "Vial attempts failed: the World 2 town was not reached. Tried again 5 min later, done"] },
];
