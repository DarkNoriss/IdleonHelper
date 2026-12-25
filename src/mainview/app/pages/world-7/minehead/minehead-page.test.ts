// The Minehead page rendered from the Sample Save (#561), and its reading of
// the Save off the page's thread (ADR 0014), without a clock (ADR 0043).
import { afterAll, afterEach, describe, expect, it, spyOn } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { navConfig } from "@/app/nav-config";
import * as parserModule from "@/parsers/minehead";
import * as rulesModule from "@/shared/minehead/rules";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { readGlance } from "./glance";
import { createGlanceReader } from "./glance-off-thread";
import { MineheadPage, MineheadView } from "./minehead-page";

type Data = Record<string, unknown>;

/** The Sample Save's text, with keys of `data` replaced. */
const saveText = (data: Data = {}): string =>
  JSON.stringify({ ...sampleSave, data: { ...sampleSave.data, ...data } });

/** `Research` of the Sample Save with single numbers replaced, by list. */
const research = (
  changes: Record<number, Record<number, unknown>>
): { Research: string } => {
  const lists = JSON.parse(sampleSave.data.Research) as unknown[][];
  for (const [list, values] of Object.entries(changes)) {
    Object.assign(lists[Number(list)]!, values);
  }
  return { Research: JSON.stringify(lists) };
};

const beaten = (opponents: unknown) => research({ 7: { 4: opponents } });

/** `Ninja` with Emporium 45 bought, which the Sample Save does not tell. */
const EMPORIUM_45 = {
  Ninja: JSON.stringify([
    ...Array.from({ length: 102 }, () => 0),
    [...Array.from({ length: 9 }, () => 0), "abS"],
  ]),
};

const legendTalent40 = (level: number) => {
  const lists = JSON.parse(sampleSave.data.Spelunk) as unknown[][];
  lists[18]![40] = level;
  return { Spelunk: JSON.stringify(lists) };
};

const levelOf = (character: number, level: number) => {
  const key = `Lv0_${character}` as keyof typeof sampleSave.data;
  const levels = sampleSave.data[key] as unknown as number[];
  return { [key]: levels.with(20, level) };
};

const render = (data: Data = {}): string => {
  const glance = readGlance(saveText(data));
  return renderToStaticMarkup(
    createElement(MineheadView, {
      state:
        glance === null
          ? { kind: "no-minehead" }
          : { kind: "ready", glance, newer: false, perHour: null },
    })
  );
};

const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:])/g, "$1")
    .trim();

const page = (data?: Data): string => text(render(data));

/** The words of the part marked `name`. */
const part = (html: string, name: string): string => {
  const found = new RegExp(`<(\\w+)[^>]*data-${name}[^>]*>(.*?)</\\1>`).exec(
    html
  );
  if (!found) {
    throw new Error(`the page has no ${name}`);
  }
  return text(found[2]!);
};

describe("the next Opponent", () => {
  it("has its name, place, HP and reward", () => {
    const shown = page();
    expect(shown).toContain("next Opponent, 13 of 32 Maizehead");
    // 2,822,824 on the game's screen, whose server value is a hair above 1.01
    expect(shown).toMatch(/about 2,822,82\d HP/);
    expect(shown).toContain("gives +1 Lens");
  });

  it("marks an HP counted with an assumed server value, and only that", () => {
    const assumed = "counted with an assumed server value";
    expect(page()).toContain(assumed);
    expect(page(beaten(10))).toContain(assumed);
    const tenth = page(beaten(9));
    expect(tenth).toContain("10 of 32 Threadhead");
    expect(tenth).toContain("Threadhead 38,164 HP");
    expect(tenth).not.toContain(assumed);
    expect(tenth).not.toMatch(/about [\d,]+ HP/);
  });

  it("has its Depth Charges once every cut is known", () => {
    expect(page({ ...EMPORIUM_45, ...beaten(13) })).toContain(
      "4 Depth Charges"
    );
    expect(page({ ...EMPORIUM_45, ...beaten(0) })).toContain(
      "1 Depth Charge ·"
    );
  });

  it("has an unknown number of Depth Charges while a cut is unknown", () => {
    expect(page()).toContain("Depth Charges unknown");
    expect(page()).not.toMatch(/\d Depth Charges?/);
  });

  it("says when the game gives no reward for it yet", () => {
    expect(page(beaten(23))).toContain("Baldhead");
    expect(page(beaten(23))).toContain("no reward in the game yet");
  });

  it("is unknown when the Save does not say how many were beaten", () => {
    const shown = page(beaten("?"));
    expect(shown).toContain("does not say which Opponent is next");
    expect(shown).not.toContain("Bronzehead");
  });

  it("is none with all 32 beaten", () => {
    for (const count of [32, 40]) {
      const shown = page(beaten(count));
      expect(shown).toContain("All 32 Opponents are beaten");
      expect(shown).not.toContain("next Opponent");
      expect(shown).not.toContain("not measured yet");
      expect(shown).toContain("Base Damage I");
    }
    expect(page(beaten(31))).toContain("32 of 32 Boghead");
  });
});

describe("the numbers", () => {
  it("say that the chance to win is not measured yet", () => {
    expect(part(render(), 'tile="chance"')).toContain("not measured yet");
    expect(part(render(), 'tile="chance"')).not.toContain("%");
  });

  it("have the daily tries left of those a day, and Mine Currency", () => {
    expect(part(render(), 'tile="tries"')).toContain("3 of 3");
    expect(part(render(), 'tile="currency"')).toContain("6.09M");
    expect(
      part(render(research({ 0: { 147: 2 }, 7: { 8: 1 } })), 'tile="tries"')
    ).toContain("1 of 5");
  });

  it("call what cannot be read unknown, never 0", () => {
    const html = render(research({ 7: { 5: "?", 8: "?" } }));
    expect(part(html, 'tile="tries"')).toContain("unknown");
    expect(part(html, 'tile="currency"')).toContain("unknown");
  });

  it("say when the tries are lost, by the Save's clock", () => {
    const clock = (secondsToReset: number) => ({
      TimeAway: JSON.stringify({
        GlobalTime: Date.now() / 1000,
        ShopRestock: secondsToReset,
      }),
    });
    expect(part(render(clock(7190)), 'tile="tries"')).toContain(
      "about 2 h 0 min to the reset, unused ones are lost"
    );
    expect(part(render(clock(-60)), 'tile="tries"')).toContain(
      "the daily reset may have passed since this Save"
    );
  });
});

describe("the Minehead upgrades", () => {
  const upgrade = (index: number, data?: Data) =>
    part(render(data), `upgrade="${index}"`);

  it("are all 29, with their levels", () => {
    expect(render().match(/data-upgrade=/g)).toHaveLength(29);
    expect(upgrade(0)).toContain("Base Damage I 96");
    expect(upgrade(1)).toContain("Numbas 6 of 17");
  });

  it("say which the active character's Research level opens", () => {
    // Research level 68 opens the 21st, Classic Flags; the 22nd needs 72.
    expect(upgrade(20)).not.toContain("opens at");
    expect(upgrade(21)).toContain("opens at Research level 72");
  });

  it("say when one is at its highest level or holds a Minehead Doubler", () => {
    expect(upgrade(10, research({ 8: { 10: 2 } }))).toContain("highest level");
    expect(upgrade(10)).not.toContain("highest level");
    const spelunk = JSON.parse(sampleSave.data.Spelunk) as unknown[];
    spelunk[51] = [4];
    const data = { Spelunk: JSON.stringify(spelunk) };
    expect(upgrade(4, data)).toContain("Minehead Doubler");
    expect(upgrade(3, data)).not.toContain("Minehead Doubler");
  });

  it("have an unknown level where the Save has none", () => {
    expect(upgrade(3, research({ 8: { 3: null } }))).toContain(
      "Bettah Numbahs unknown"
    );
  });
});

describe("what would cut Depth Charges", () => {
  const cut = (name: string, data?: Data) =>
    part(render(data), `cut="${name}"`);

  it("says of each whether the account has it", () => {
    expect(cut("superBit66")).toStartWith("have Super Bit 66");
    expect(cut("cloud41")).toStartWith("have Equinox cloud 41");
    expect(cut("legendTalent40")).toStartWith("missing Legend talent 40");
    expect(cut("cloud41", { WeeklyBoss: "{}" })).toStartWith("missing");
  });

  it("calls one the Save does not tell unknown", () => {
    expect(cut("emporium45")).toStartWith("unknown Jade Emporium bonus 45");
    expect(cut("emporium45", EMPORIUM_45)).toStartWith("have");
  });

  it("says how much of Legend talent 40 the account has", () => {
    expect(cut("legendTalent40", legendTalent40(3))).toStartWith(
      "in part Legend talent 40: level 3 takes 2 away"
    );
    expect(cut("legendTalent40", legendTalent40(5))).toStartWith("have");
  });

  it("is left out with all 32 Opponents beaten", () => {
    expect(render(beaten(32))).not.toContain("data-cut");
  });
});

describe("what shows only when it applies", () => {
  it("Minehead not open yet", () => {
    const shown = page(research({ 0: { 129: 0 } }));
    expect(shown).toContain("Minehead is not open yet");
    expect(shown).toContain("Grid square J6, Mr Minehead Linguistics");
    expect(shown).not.toContain("next Opponent");
    expect(page()).not.toContain("not open yet");
  });

  it("a Save that does not say whether it is open", () => {
    const shown = page(research({ 0: { 129: "?" } }));
    expect(shown).toContain("does not say whether Minehead is open");
    expect(shown).toContain("Maizehead");
  });

  it("another character with a higher Research level", () => {
    const words = "has a higher Research level";
    expect(page()).not.toContain(words);
    expect(page(levelOf(5, 70))).toContain(
      `Character 6 ${words}: 70, the active one 68`
    );
  });

  it("a Save without Minehead", () => {
    expect(page({ Research: "" })).toContain("this Save holds no Minehead");
  });
});

it("has no button and no switch under its title before the other modes work", () => {
  expect(render()).not.toMatch(/<(button|input|select)|role="switch"/);
});

it("is reached from the World 7 menu", () => {
  const world7 = navConfig.find(({ title }) => title === "world-7");
  expect(world7).toMatchObject({
    items: expect.arrayContaining([
      { title: "minehead", page: "world7/minehead" },
    ]),
  });
});

describe("the Save is read off the page's thread", () => {
  const reader = createGlanceReader();
  afterAll(() => reader.dispose());
  let spies: { mockRestore: () => void }[] = [];
  afterEach(() => {
    for (const spy of spies) {
      spy.mockRestore();
    }
    spies = [];
  });
  const watch = () => {
    const parse = spyOn(parserModule, "parseMinehead");
    const hp = spyOn(rulesModule, "opponentHp");
    spies.push(parse, hp);
    return { parse, hp };
  };

  it("paints at once, and neither parses nor counts in the render", () => {
    const save = saveText();
    const { parse, hp } = watch();
    const json = spyOn(JSON, "parse");
    spies.push(json);
    const html = renderToStaticMarkup(
      createElement(MineheadPage, { rawJson: save })
    );
    expect(html).toContain("reading Minehead from the Save");
    expect(json).not.toHaveBeenCalled();
    expect(parse).not.toHaveBeenCalled();
    expect(hp).not.toHaveBeenCalled();
  });

  it("answers from the worker as in place, with nothing done here", async () => {
    const save = saveText();
    const here = readGlance(save);
    await reader.ask(save); // the worker is up
    const { parse } = watch();
    expect(await reader.ask(save)).toEqual(here);
    expect(parse).not.toHaveBeenCalled();
  });

  it("reads it in place, after the paint, where no worker can start", async () => {
    const save = saveText();
    const expected = readGlance(save);
    const { Worker } = globalThis;
    spies.push(spyOn(console, "warn").mockImplementation(() => {}));
    globalThis.Worker = class {
      constructor() {
        throw new Error("no workers here");
      }
    } as unknown as typeof Worker;
    try {
      const inPlace = createGlanceReader();
      const { parse } = watch();
      const answer = inPlace.ask(save);
      expect(parse).not.toHaveBeenCalled();
      expect(await answer).toEqual(expected);
      expect(parse).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.Worker = Worker;
    }
  });
});
