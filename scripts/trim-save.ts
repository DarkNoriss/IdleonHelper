// scripts/trim-save.ts
//
// Usage: bun scripts/trim-save.ts <raw save file> [out file] [--only <key,key,...>]
//
// Trims a raw Save envelope (`{ data, companion, ... }`, the `GET /save` answer
// or the view's persisted `raw-json-storage` value that wraps it) into the
// Sample Save,
// `docs/game-data/sample-save.json` by default. The allow-list is the key index
// in `docs/game-data/README.md`: mapped and partly keys keep their values,
// every other key keeps its name with an empty value, and envelope fields other
// than `data` and `companion` are nulled. The character names in `CogO` become
// made-up ones, and nothing is written while one is left anywhere. With `--only`
// the named keys of `data` are replaced in the file as it is, and all others
// stay. Prints counts only, never values.
// Give each new top-level key an index row before trimming (the index test
// fails until you do), and never commit the raw file.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  characterNames,
  namesLeft,
  parseKeyIndex,
  refreshSample,
  trimSave,
} from "../src/shared/game-data/key-index";

const DOCS = path.resolve(import.meta.dir, "../docs/game-data");

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { only: { type: "string" } },
});
const [rawPath, outPath = path.join(DOCS, "sample-save.json")] = positionals;
if (!rawPath) {
  console.error(
    "Usage: bun scripts/trim-save.ts <raw save file> [out file] [--only <key,key,...>]"
  );
  process.exit(1);
}

let raw = JSON.parse(readFileSync(rawPath, "utf8")) as Record<string, unknown>;
const persisted = (raw.state as { rawJson?: unknown } | undefined)?.rawJson;
if (typeof persisted === "string") {
  raw = JSON.parse(persisted) as Record<string, unknown>;
}

if (typeof raw.save === "object" && raw.save !== null) {
  raw = raw.save as Record<string, unknown>;
}

const index = parseKeyIndex(readFileSync(path.join(DOCS, "README.md"), "utf8"));
const only = values.only?.split(",").map((key) => key.trim());
const sample = only
  ? refreshSample(
      JSON.parse(readFileSync(outPath, "utf8")) as Record<string, unknown>,
      raw,
      index,
      only
    )
  : trimSave(raw, index);

const names = characterNames(raw);
const left = namesLeft(sample, names);
if (left > 0) {
  console.error(`${left} character names would be left: nothing written`);
  process.exit(1);
}
console.log(`${names.length} character names in the raw Save, 0 left`);
writeFileSync(outPath, `${JSON.stringify(sample, null, 2)}\n`);

for (const document of ["data", "companion"] as const) {
  const keys = Object.keys((sample[document] as object | null) ?? {});
  const indexed = new Set(index[document].map((r) => r.key));
  const kept = index[document].filter(
    (r) => r.status !== "unknown" && keys.includes(r.key)
  ).length;
  const unindexed = keys.filter((k) => !indexed.has(k));
  console.log(
    `${document}: ${keys.length} keys, ${kept} kept with values` +
      (unindexed.length > 0
        ? `, ${unindexed.length} not in the index: ${unindexed.join(" ")}`
        : "")
  );
}
console.log(`wrote ${outPath}`);
