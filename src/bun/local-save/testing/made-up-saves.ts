// Made-up Local saves, in the text the game writes (Haxe's Serializer), with
// the few keys the reader takes and some of every kind it has to read past.

const text = (value: string): string => {
  const encoded = encodeURIComponent(value);
  return `y${encoded.length}:${encoded}`;
};

/**
 * Long enough that a write takes several records of the LevelDB log, and
 * repeating enough that Chromium packs its table.
 */
const filler = (seed: number): string => {
  let state = seed;
  let made = "";
  while (made.length < 40_000) {
    state = (state * 48_271) % 2_147_483_647;
    made += state % 3 === 0 ? state.toString(36) : "MadeUpItem";
  }
  return made;
};

export const madeUpSave = (values: {
  /** `MinimizeTime`, as the text has it; left out when null. */
  readonly minimizeTime: string | null;
  readonly cloudsaveTimer: number | null;
  readonly character: string | null;
  readonly names: readonly string[];
  readonly filler?: string;
}): string =>
  [
    "o",
    text("Filler"),
    text(values.filler ?? ""),
    text("Kinds"),
    // An array of each kind: null, true, false, 0, NaN, infinities, a run of
    // nulls, a date, a list, an int map, a string map, and references back to
    // the first string and to the string map.
    "antfzkmpu3v2026-01-02 03:04:05lzhq:1i5:-2d1.5e3hb",
    text("some key"),
    "i-7hR0r5h",
    text("UserInfo"),
    `a${values.character === null ? "n" : text(values.character)}i3h`,
    text("GetPlayersUsernames"),
    `a${values.names.map(text).join("")}h`,
    ...(values.cloudsaveTimer === null
      ? []
      : [text("CloudsaveTimer"), `i${values.cloudsaveTimer}`]),
    ...(values.minimizeTime === null
      ? []
      : [text("MinimizeTime"), values.minimizeTime]),
    "g",
  ].join("");

export const NAMES = ["Mock_One", "Zoë Test", "Sample3"] as const;

/** The states the test data holds, oldest first. */
export const SAVES: readonly string[] = [
  // In play is a name that is not in the list.
  madeUpSave({
    minimizeTime: "d1700000000.25",
    cloudsaveTimer: 1000,
    character: "Nobody_Here",
    names: NAMES,
    filler: filler(1),
  }),
  madeUpSave({
    minimizeTime: "d1700000180.5",
    cloudsaveTimer: 1180,
    character: "Sample3",
    names: NAMES,
    filler: filler(2),
  }),
  madeUpSave({
    minimizeTime: "d1700000360.75",
    cloudsaveTimer: 1360,
    character: "Zoë Test",
    names: NAMES,
    filler: filler(3),
  }),
];
