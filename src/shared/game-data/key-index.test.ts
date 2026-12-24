import { describe, expect, test } from "bun:test";
import { parseKeyIndex, parseRawSave, trimSave } from "./key-index";

const README = `# Game data

Some prose with a table that is not the index:

| Key | Type / unit |
| --- | --- |
| \`Nope\` | int |

## Key index

### \`data\`

| Key | Status | Doc |
| --- | --- | --- |
| \`Sushi\` | mapped | [sushi-station.md](sushi-station.md) |
| \`Lv0_0\` | partly | [sushi-station.md](sushi-station.md#research-level) |
| \`Atoms\` | unknown | - |

### \`companion\`

| Key | Status | Doc |
| --- | --- | --- |
| \`l\` | unknown | - |

## After the index

| Key | Status | Doc |
| --- | --- | --- |
| \`Ignored\` | mapped | [x.md](x.md) |
`;

describe("parseKeyIndex", () => {
  test("reads one row per key under each Save document heading", () => {
    expect(parseKeyIndex(README)).toEqual({
      data: [
        { key: "Sushi", status: "mapped", doc: "sushi-station.md" },
        { key: "Lv0_0", status: "partly", doc: "sushi-station.md" },
        { key: "Atoms", status: "unknown", doc: null },
      ],
      companion: [{ key: "l", status: "unknown", doc: null }],
    });
  });

  test("refuses a status outside mapped / partly / unknown", () => {
    const bad = README.replace("| `Atoms` | unknown |", "| `Atoms` | maybe |");
    expect(() => parseKeyIndex(bad)).toThrow(/Atoms.*maybe/);
  });

  test("refuses a key listed twice in one document", () => {
    const bad = README.replace("| `Atoms` |", "| `Sushi` |");
    expect(() => parseKeyIndex(bad)).toThrow(/Sushi.*twice/);
  });
});

describe("trimSave", () => {
  const index = parseKeyIndex(README);
  const raw = {
    data: {
      Sushi: "[[0,1],[1,-1]]",
      Lv0_0: [1, 2, 3],
      Atoms: [5, 6],
      Fresh: { a: 1 },
      Name: "someone",
      Count: 12,
      Flag: true,
      Gone: null,
    },
    companion: { l: ["27,1"], s: 99 },
    charNames: ["someone"],
    accountCreateTime: 1_700_000_000,
    lastUpdated: 1_800_000_000,
    guildData: { name: "guild" },
  };

  test("keeps mapped and partly values and empties every other key by type", () => {
    expect(trimSave(raw, index)).toEqual({
      data: {
        Sushi: "[[0,1],[1,-1]]",
        Lv0_0: [1, 2, 3],
        Atoms: [],
        Fresh: {},
        Name: "",
        Count: 0,
        Flag: false,
        Gone: null,
      },
      companion: { l: [], s: 0 },
      charNames: null,
      accountCreateTime: null,
      lastUpdated: null,
      guildData: null,
    });
  });

  test("keeps a missing companion document null", () => {
    expect(trimSave({ data: {}, companion: null }, index)).toEqual({
      data: {},
      companion: null,
    });
  });

  test("refuses a raw Save without a data document", () => {
    expect(() => trimSave({ companion: {} }, index)).toThrow(/data/);
  });
});

test("parseRawSave opens a Save as it is and as the view keeps it", () => {
  const save = { data: { Sushi: "[]" }, companion: null };
  const kept = { state: { rawJson: JSON.stringify(save) }, version: 0 };
  expect(parseRawSave(JSON.stringify(save))).toEqual(save);
  expect(parseRawSave(JSON.stringify(kept))).toEqual(save);
});
