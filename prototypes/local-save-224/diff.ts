// PROTOTYPE (#224), throwaway. Reads the game's local save and the cloud Save
// the app holds, both read-only, adapts the local one with the game's own
// builder and diffs them key by key. Prints key names, kinds and counts only:
// never a value (no names, ids or tokens leave this script).
//
//   bun diff.ts <game leveldb dir> <app leveldb dir> <app.asar> [--json out.json]
import { writeFileSync } from "node:fs";
import { extractBuilder, runForAllCharacters } from "./adapter";
import { unserialize } from "./haxe";
import { latest, localStorageString, readAll } from "./leveldb";

const [gameDir, appDir, asar] = process.argv.slice(2);
const jsonOut = process.argv.includes("--json") ? process.argv[process.argv.indexOf("--json") + 1] : null;

const t0 = performance.now();
const g = readAll(gameDir!);
const ms = latest(g.entries, "mySave")[0]!;
const attrs = unserialize(localStorageString(ms.value!)) as Record<string, unknown>;
const tRead = performance.now() - t0;

const a = readAll(appDir!);
const env = JSON.parse(JSON.parse(localStorageString(latest(a.entries, "raw-json-storage")[0]!.value!)).state.rawJson);
const cloud = env.data as Record<string, unknown>;

const { src, bytes } = extractBuilder(asar!);
const { doc, kinds, ms: tBuild } = runForAllCharacters(src, attrs, cloud);

const shape = (v: unknown): string => {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "string") {
    const s = v.trim();
    if ((s.startsWith("[") || s.startsWith("{")) && (() => { try { JSON.parse(s); return true; } catch { return false; } })()) return "json-string";
    return "string";
  }
  return typeof v;
};
const norm = (v: unknown): unknown => (shape(v) === "json-string" ? JSON.parse(v as string) : v);
/** Leaf paths that differ (count only) and whether the structure differs. */
const cmp = (x: unknown, y: unknown, path: string, out: { leaves: number; struct: string[] }) => {
  if (x === y || (typeof x === "number" && typeof y === "number" && Number.isNaN(x) && Number.isNaN(y))) return;
  const ax = Array.isArray(x), ay = Array.isArray(y);
  const ox = x && typeof x === "object", oy = y && typeof y === "object";
  if (ox && oy && ax === ay) {
    const ks = new Set([...Object.keys(x as object), ...Object.keys(y as object)]);
    for (const k of ks) {
      const inx = k in (x as object), iny = k in (y as object);
      if (inx !== iny) { if (out.struct.length < 3) out.struct.push(`${path}.${k}:${inx ? "local-only" : "cloud-only"}`); out.leaves++; continue; }
      cmp((x as any)[k], (y as any)[k], `${path}.${k}`, out);
    }
    return;
  }
  if (typeof x !== typeof y || ax !== ay) {
    if (out.struct.length < 3) out.struct.push(`${path}:${shape(x)}≠${shape(y)}`);
  }
  out.leaves++;
};

type Row = { key: string; status: string; kindLocal?: string; shapeLocal?: string; shapeCloud?: string; leaves?: number; struct?: string[] };
const rows: Row[] = [];
for (const k of new Set([...Object.keys(doc), ...Object.keys(cloud)])) {
  const inL = k in doc, inC = k in cloud;
  if (!inL) { rows.push({ key: k, status: "cloud-only", shapeCloud: shape(cloud[k]) }); continue; }
  if (!inC) { rows.push({ key: k, status: "local-only", kindLocal: kinds[k], shapeLocal: shape(doc[k]) }); continue; }
  const sl = shape(doc[k]), sc = shape(cloud[k]);
  const out = { leaves: 0, struct: [] as string[] };
  cmp(norm(doc[k]), norm(cloud[k]), k, out);
  const status = sl !== sc ? "shape-differs" : out.leaves === 0 ? "equal" : out.struct.length ? "structure-differs" : "values-differ";
  rows.push({ key: k, status, kindLocal: kinds[k], shapeLocal: sl, shapeCloud: sc, leaves: out.leaves, struct: out.struct });
}

const by = (s: string) => rows.filter((r) => r.status === s);
const base = (k: string) => k.replace(/_\d+$/, "_N");
const groups = (rs: Row[]) => [...new Set(rs.map((r) => base(r.key)))];
console.log(`local read+unserialize ${Math.round(tRead)} ms, builder ${bytes} B ran in ${Math.round(tBuild)} ms`);
console.log(`local attrs ${Object.keys(attrs).length} -> adapted keys ${Object.keys(doc).length}; cloud keys ${Object.keys(cloud).length}`);
console.log(`local CloudsaveTimer ${attrs.CloudsaveTimer} vs cloud ${cloud.CloudsaveTimer}`);
for (const s of ["equal", "values-differ", "structure-differs", "shape-differs", "local-only", "cloud-only"]) {
  const rs = by(s);
  console.log(`\n## ${s}: ${rs.length}`);
  if (s === "equal") { console.log(groups(rs).join(" ")); continue; }
  for (const r of rs) console.log(`  ${r.key} ${r.kindLocal ?? ""} ${r.shapeLocal ?? ""}→${r.shapeCloud ?? ""} leaves=${r.leaves ?? ""} ${r.struct?.join(" ") ?? ""}`);
}
const kindCounts: Record<string, number> = {};
for (const k of Object.values(kinds)) kindCounts[k] = (kindCounts[k] ?? 0) + 1;
console.log("\nbuilder entry kinds", kindCounts);
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(rows, null, 1));
