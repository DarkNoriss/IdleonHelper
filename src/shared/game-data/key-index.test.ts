import { describe, expect, test } from "bun:test";
import {
  characterNames,
  namesLeft,
  parseKeyIndex,
  parseRawSave,
  refreshSample,
  trimSave,
} from "./key-index";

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

const COGS = `${README.split("## After the index")[0]!.replace(
  "| `Atoms` | unknown | - |",
  "| `Atoms` | unknown | - |\n| `CogO` | mapped | [construction.md](construction.md) |"
)}`;

describe("character names in CogO", () => {
  const index = parseKeyIndex(COGS);
  const board = ["Player_Some_One", "Blank", "CogY", "Player_Other"];
  const raw = (cogO: unknown) => ({ data: { CogO: cogO } });

  test("become made-up ones, the same one wherever a character stands", () => {
    const cogs = [...board, "Player_Some_One"];
    expect(trimSave(raw(JSON.stringify(cogs)), index).data).toEqual({
      CogO: JSON.stringify([
        "Player_Hero1",
        "Blank",
        "CogY",
        "Player_Hero2",
        "Player_Hero1",
      ]),
    });
  });

  test("are replaced in a list that is not a JSON string too", () => {
    expect(trimSave(raw(board), index).data).toEqual({
      CogO: ["Player_Hero1", "Blank", "CogY", "Player_Hero2"],
    });
  });

  test("are not let through in a CogO that cannot be read", () => {
    expect(() => trimSave(raw('["Player_Some_One"'), index)).toThrow(/CogO/);
  });

  test("are listed from a raw Save, and found wherever else they stand", () => {
    const names = characterNames(raw(JSON.stringify(board)));
    expect(names).toEqual(["Some_One", "Other"]);
    expect(namesLeft({ data: { Notes: ["by Other"] } }, names)).toBe(1);
    expect(namesLeft({ data: { Other: 1, Mothers: "Others" } }, names)).toBe(1);
    expect(namesLeft({ data: { Mothers: "Others" } }, names)).toBe(0);
  });
});

describe("refreshSample", () => {
  const index = parseKeyIndex(COGS);
  const sample = {
    data: { Sushi: "old", Lv0_0: [1], Atoms: [], CogO: "" },
    companion: { l: [] },
    charNames: null,
  };
  const raw = {
    data: {
      Sushi: "new",
      Lv0_0: [9],
      Atoms: [5],
      CogO: '["Player_Someone"]',
    },
    companion: { l: ["27"] },
    charNames: ["Someone"],
  };

  test("replaces only the named keys, trimmed, and keeps the rest", () => {
    expect(refreshSample(sample, raw, index, ["CogO"])).toEqual({
      ...sample,
      data: { ...sample.data, CogO: '["Player_Hero1"]' },
    });
  });

  test("refuses a key whose value the index does not let through", () => {
    expect(() => refreshSample(sample, raw, index, ["Atoms"])).toThrow(/Atoms/);
  });

  test("refuses a key the raw Save lacks", () => {
    expect(() => refreshSample(sample, raw, index, ["CogM"])).toThrow(/CogM/);
  });
});

test("parseRawSave opens a Save as it is, as the view keeps it and as GET /save answers", () => {
  const save = { data: { Sushi: "[]" }, companion: null };
  const answer = { save, at: 1 };
  const kept = { state: { rawJson: JSON.stringify(save) }, version: 0 };
  expect(parseRawSave(JSON.stringify(save))).toEqual(save);
  expect(parseRawSave(JSON.stringify(kept))).toEqual(save);
  expect(parseRawSave(JSON.stringify(answer))).toEqual(save);
});
