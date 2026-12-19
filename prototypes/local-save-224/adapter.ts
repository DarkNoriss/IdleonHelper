// PROTOTYPE (#224), throwaway. Turns the local save's game attributes into the
// cloud Save's shape by running the game's OWN cloud-save builder
// (`_customBlock_CloudSAVE` in N.js) against them, with shims for the few
// runtime helpers it touches. The builder text is read from the installed
// app.asar, read-only. Its minified helper names (a, t, c, D, n, h, l, v) are
// this game version's: a game update can rename them.
import { closeSync, openSync, readSync } from "node:fs";
import { HxMap } from "./haxe";

const readAsarFile = (asar: string, want: string): string => {
  const fd = openSync(asar, "r");
  const head = Buffer.alloc(16);
  readSync(fd, head, 0, 16, 0);
  const hsize = head.readUInt32LE(4);
  const jlen = head.readUInt32LE(12);
  const j = Buffer.alloc(jlen);
  readSync(fd, j, 0, jlen, 16);
  let node = JSON.parse(j.toString("utf8"));
  for (const part of want.split("/")) node = node.files[part];
  const buf = Buffer.alloc(node.size);
  readSync(fd, buf, 0, node.size, 8 + hsize + Number(node.offset));
  closeSync(fd);
  return buf.toString("utf8");
};

export const extractBuilder = (asar: string): { src: string; bytes: number } => {
  const n = readAsarFile(asar, "distBuild/static/game/N.js");
  const st = n.indexOf("v._customBlock_CloudSAVE=function");
  if (st < 0) throw new Error("builder not found: the game's code changed");
  let d = 0;
  let j = n.indexOf("{", st);
  for (;; j++) {
    if (n[j] === "{") d++;
    else if (n[j] === "}" && --d === 0) break;
  }
  return { src: n.slice(st, j + 1), bytes: j + 1 - st };
};

/** The wrapper's bridge (lib/firebase.js) as observed against the cloud doc:
 *  Firestore has no arrays in arrays, so an inner array becomes
 *  `{ "0": v, ..., length: n }`; maps go up as JSON strings. */
const toSparse = (a: unknown[]): Record<string, unknown> => {
  const o: Record<string, unknown> = {};
  a.forEach((x, i) => (o[String(i)] = Array.isArray(x) ? toSparse(x) : x));
  o.length = a.length;
  return o;
};
const bridgeList = (v: unknown): unknown =>
  Array.isArray(v) ? v.map((x) => (Array.isArray(x) ? toSparse(x) : x)) : v;

/** Haxe Std.string / Stencyl asNumber, as far as the builder needs them. */
const stdString = (x: unknown): string => (x == null ? "null" : String(x));
const asNumber = (x: unknown): number => {
  if (x == null) return 0;
  if (typeof x === "number") return x;
  if (typeof x === "boolean") return x ? 1 : 0;
  return Number.parseFloat(String(x));
};

/** Firestore-side value of a Haxe runtime value (maps become plain objects). */
const plain = (v: unknown): unknown => {
  if (v instanceof HxMap) return Object.fromEntries(Object.entries(v.h).map(([k, x]) => [k, plain(x)]));
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
};

export const runBuilder = (
  src: string,
  attrs: Record<string, unknown>,
  previousCloud: Record<string, unknown> | null
): { doc: Record<string, unknown>; kinds: Record<string, string>; ms: number } => {
  const doc: Record<string, unknown> = {};
  const kinds: Record<string, string> = {};
  const put = (kind: string, k: string, v: unknown) => {
    kinds[k] = kind;
    doc[k] = v;
  };
  const engine = { gameAttributes: { h: attrs }, getGameAttribute: (k: string) => attrs[k] };
  const t = {
    beginSave: () => {},
    commitSave: () => {},
    isNaN: (x: number) => Number.isNaN(x),
    addSaveEntry: (k: string, v: unknown) => put("entry", k, plain(v)),
    addSaveEntryString: (k: string, v: unknown) => put("string", k, String(v)),
    addSaveEntryList: (k: string, v: unknown) => put("list", k, bridgeList(plain(v))),
    addSaveEntryJsonList: (k: string, v: unknown) => put("json", k, JSON.stringify(v)),
    addSaveEntryMap: (k: string, v: unknown) => put("map", k, JSON.stringify(plain(v))),
    addSaveEntrySparseList: (k: string, v: unknown[]) => {
      const o: Record<string, unknown> = {};
      v.forEach((x, i) => {
        if (x != null && Object.keys((x as HxMap).h).length !== 0) o[String(i)] = plain(x);
      });
      put("sparse", k, JSON.stringify(o));
    },
    // The builder reads two things back from the last cloud doc it loaded.
    getLoad: (k: string) => previousCloud?.[k] ?? 0,
    getLoadMap: (k: string) => {
      const m = new HxMap();
      const prev = previousCloud?.[k];
      Object.assign(m.h, typeof prev === "string" ? JSON.parse(prev) : (prev ?? {}));
      return m;
    },
  };
  const c = { asNumber, getCurrentSceneName: () => "w7a" };
  const D = { mapCount: (m: HxMap) => Object.keys(m.h).length };
  const n = { __cast: (x: unknown) => x };
  const h = { string: stdString };
  const v: Record<string, () => void> = {};
  const fn = new Function("a", "t", "c", "D", "n", "h", "l", "v", `${src};`);
  const t0 = performance.now();
  fn({ engine }, t, c, D, n, h, HxMap, v);
  v._customBlock_CloudSAVE!();
  return { doc, kinds, ms: performance.now() - t0 };
};

/** PlayerDATABASE field -> where the builder reads it for the active
 *  character (the inverse of `_customBlock_add_new_player_to_database`). */
const swapIn = (attrs: Record<string, unknown>, ch: HxMap, name: string): Record<string, unknown> => {
  const o: Record<string, unknown> = { ...attrs };
  const withAt = (k: string, i: number, v: unknown) => {
    const a = [...(o[k] as unknown[])];
    a[i] = v;
    o[k] = a;
  };
  for (const [f, v] of Object.entries(ch.h)) {
    if (f === "ObolEquippedMap" || f === "ObolEquippedOrder") withAt(f, 0, v);
    else if (f === "PostOfficeInfo") withAt(f, 3, v);
    else if (f === "CardEquip") withAt("Cards", 2, v);
    else if (f === "CSetEq") withAt("Cards", 3, v);
    else if (f === "Prayers") o.PrayersActive = v;
    else if (f === "PldTraps") o.PlacedTraps = v;
    else if (f === "PlayerAwayTime") {
      const m = new HxMap();
      Object.assign(m.h, (attrs.TimeAway as HxMap).h, { Player: v });
      o.TimeAway = m;
    } else o[f] = v;
  }
  o.UserInfo = [name, ...(attrs.UserInfo as unknown[]).slice(1)];
  return o;
};

/** The builder once per character: the active one as the game does, every
 *  other one swapped in from PlayerDATABASE, keeping its own `_<i>` keys. */
export const runForAllCharacters = (
  src: string,
  attrs: Record<string, unknown>,
  previousCloud: Record<string, unknown> | null
) => {
  const base = runBuilder(src, attrs, previousCloud);
  const names = attrs.GetPlayersUsernames as string[];
  const active = (attrs.UserInfo as string[])[0];
  const pdb = (attrs.PlayerDATABASE as HxMap).h;
  let ms = base.ms;
  names.forEach((name, i) => {
    if (name === active || !pdb[name]) return;
    const r = runBuilder(src, swapIn(attrs, pdb[name] as HxMap, name), previousCloud);
    ms += r.ms;
    for (const [k, v] of Object.entries(r.doc)) {
      if (k.endsWith(`_${i}`) && !(k in base.doc)) {
        base.doc[k] = v;
        base.kinds[k] = r.kinds[k]!;
      }
    }
  });
  return { ...base, ms };
};
