import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseKeyIndex, SAVE_DOCUMENTS } from "./key-index";

// The committed Game-data docs: the key index in the README must list exactly
// the Sample Save's top-level keys, and every mapped / partly row must link a
// doc that exists. A refreshed Sample Save with a new key fails here until the
// key gets an index row.
const DOCS = path.resolve(import.meta.dir, "../../../docs/game-data");
const index = parseKeyIndex(readFileSync(path.join(DOCS, "README.md"), "utf8"));
const sample = JSON.parse(
  readFileSync(path.join(DOCS, "sample-save.json"), "utf8")
) as Record<string, Record<string, unknown> | null>;

describe("Game-data key index", () => {
  for (const document of SAVE_DOCUMENTS) {
    test(`lists exactly the Sample Save's ${document} keys`, () => {
      const indexed = index[document].map((r) => r.key).sort();
      const saved = Object.keys(sample[document] ?? {}).sort();
      expect({
        missingFromIndex: saved.filter((k) => !indexed.includes(k)),
        notInSampleSave: indexed.filter((k) => !saved.includes(k)),
      }).toEqual({ missingFromIndex: [], notInSampleSave: [] });
    });

    test(`links an existing doc from every mapped or partly ${document} key`, () => {
      const broken = index[document]
        .filter((r) => r.status !== "unknown")
        .filter((r) => r.doc === null || !existsSync(path.join(DOCS, r.doc)))
        .map((r) => `${r.key} -> ${r.doc ?? "(no link)"}`);
      expect(broken).toEqual([]);
    });
  }

  test("the Sample Save keeps no envelope field but data and companion", () => {
    const filled = Object.entries(sample)
      .filter(
        ([field]) => !(SAVE_DOCUMENTS as readonly string[]).includes(field)
      )
      .filter(([, value]) => value !== null)
      .map(([field]) => field);
    expect(filled).toEqual([]);
  });
});
