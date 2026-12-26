// Reads the whole Frames of the Alchemy sittings (#636, #654, #698) and compares what
// they show with the Save of that time. The Frames show a real account, so they
// stay on the machine: this prints how many read right, never what they said.
//
//   bun scripts/check-alchemy-frames.ts <folder with w636, w654 and w654b>

import { readdirSync } from "node:fs";
import { basename, join } from "node:path";
import type { Game } from "../src/bun/game/game";
import { startTestBackend } from "../src/bun/game/test-backend";
import { createFrameGame } from "../src/bun/scripts/_shared/testing/frame-game";
import {
  type AlchemyTab,
  isPrismatic,
  isWithoutPanel,
  readAlchemy,
  readFragments,
  readLevel,
  readPanelParts,
  readParticlePart,
  readPrices,
} from "../src/bun/scripts/world2/alchemy/alchemy-screen";
import { readCharacterList } from "../src/bun/scripts/world2/alchemy/character-list";
import {
  readBargainTag,
  readCauldronBars,
  readCauldronPanel,
  readLiquidHeld,
  readLiquidPanel,
  readShelf,
  readVialPanel,
} from "../src/bun/scripts/world2/alchemy/panels";
import {
  readOpenSigil,
  readPayToWinLevel,
  readPayToWinPicks,
} from "../src/bun/scripts/world2/alchemy/pay-to-win-screen";
import { liquidCosts, particlePrice } from "../src/shared/alchemy/formulas";
import { amountShown, shownAmount } from "../src/shared/alchemy/shown-amount";

type Saved = {
  bubbles: number[][];
  /** The page of each cauldron, from 0. */
  pages: number[];
  particles: number;
  particleLeft: number;
  prisma: number;
  prismaBubbles: string;
  vials: number[];
  /** Boosts, then Cap and Rate: progress and level, four for each. */
  boosts: [progress: number, level: number][][];
  /** Vials at 2, players at 3. */
  p2w: number[][];
  /** The post of each character at 1. A Sigil is 100 and up. */
  jobs: [unknown, number[]];
};

/** The Sigil whose panel is open: the ones clicked in #654. Its panel shows
 *  some Frames after the click. */
const CLICKED_SIGILS: [name: RegExp, sigil: number][] = [
  [/w654\/20-sigil$/, 5],
  [/w654b\/03-sigil/, 5],
  [/w654b\/05-sigil/, 17],
];

/** The `flatIndex` of the Bubble that was clicked open before each Frame. */
const OPENED: Record<string, number> = {
  "w636/07-bubble-1": 0,
  "w636/07-bubble-2": 0,
  "w654/02-power30": 30,
  "w654/03-switch-power31": 31,
  "w654/05-quicc30": 65,
  "w654/07-highiq30": 100,
  "w654/09-power25-w6": 25,
  // Taken before the panel was gone.
  "w654/10-outside": 25,
  "w654/11-kazam32": 137,
};

/** By the name of the Frame, or of a sitting's Frames, the tab that was open. */
const tabOf = (name: string): AlchemyTab | null => {
  if (/04-liquid|shelf|chars|1[67]-liquid|07-liquid|-tag/.test(name)) {
    return "liquid";
  }
  if (/04-vials|18-vial|19-vial/.test(name)) {
    return "vials";
  }
  if (/p2w|sigil|22-look|w654b\/04-close|w654b\/06-close/.test(name)) {
    return "payToWin";
  }
  return "brewing";
};

const NOT_ALCHEMY = /rest|codex|quikref|after-escape|closed$|after-exit|end$/;
const CLOSED_PANEL =
  /cauldron-closed|liquid-closed|vial-closed|sigil-closed|tag-closed/;

const folder = process.argv[2];
if (!folder) {
  console.error("Name the folder with the Frames.");
  process.exit(1);
}

const tally = new Map<string, { right: number; wrong: string[] }>();
const check = (what: string, frame: string, isRight: boolean) => {
  const one = tally.get(what) ?? { right: 0, wrong: [] };
  tally.set(what, one);
  if (isRight) {
    one.right++;
  } else {
    one.wrong.push(frame);
  }
};

/** Everything of #698 on one Frame. */
const checkPanels = async (
  game: Game,
  name: string,
  save: Saved,
  tab: AlchemyTab | null
) => {
  const cauldron = await readCauldronPanel(game);
  check(
    "cauldron panel",
    name,
    (cauldron !== null) === name.endsWith("14-cauldron")
  );
  if (cauldron) {
    check(
      "cauldron: side and BREW",
      name,
      cauldron.cauldron === 0 &&
        cauldron.side === "bubble" &&
        cauldron.brew === "short"
    );
    const bars = await readCauldronBars(game, cauldron.cauldron);
    check("cauldron: full bars and what fills one", name, bars?.bars === 0);
  }
  const liquid = await readLiquidPanel(game);
  check("liquid panel", name, (liquid !== null) === name.endsWith("16-liquid"));
  if (liquid) {
    const [, , cap, rate] = save.boosts[4]!;
    check(
      "liquid: levels, pick and DECANT",
      name,
      liquid.liquid === 0 &&
        liquid.cap === cap![1] &&
        liquid.rate === rate![1] &&
        liquid.picked === "none" &&
        liquid.decant === "short"
    );
    const held = await readLiquidHeld(game, liquid.liquid);
    check(
      "liquid: what is held and the cap",
      name,
      held !== null && amountShown(held.have) <= amountShown(held.cap)
    );
  }
  const vial = await readVialPanel(game);
  check("Vial panel", name, (vial !== null) === name.endsWith("18-vial"));
  if (vial) {
    check(
      "Vial: level, prices and UPGRADE",
      name,
      vial.vial === 0 &&
        vial.level === save.vials[0] &&
        vial.prices.every((price) => price === "max level") &&
        vial.upgrade === "short"
    );
  }
  const shelf = await readShelf(game);
  if (tab === "liquid") {
    check(
      "shelf",
      name,
      shelf === (/shelf-right|shelf2|-tag/.test(name) ? 2 : 1)
    );
  } else {
    check("no shelf", name, shelf === null);
  }
  const tag = await readBargainTag(game);
  check("Bargain Tag panel", name, (tag !== null) === name.endsWith("09-tag"));
  if (tag) {
    // One had been bought that day, by the picture.
    check(
      "Bargain Tag: percent, prices and PURCHASE",
      name,
      tag.percentOff === 25 &&
        tag.prices.every((price) => price?.need === "1" && !price.short) &&
        tag.purchase === "payable"
    );
  }

  const sigil = await readOpenSigil(game);
  if (tab === "payToWin") {
    const clicked = CLICKED_SIGILS.find(([one]) => one.test(name))?.[1];
    check(
      "open Sigil",
      name,
      clicked === undefined
        ? sigil === "none" || /close/.test(name)
        : sigil === clicked || sigil === "none"
    );
    if (clicked !== undefined || /close/.test(name)) {
      console.log(name, "Sigil", sigil);
    }
    const picks = await readPayToWinPicks(game);
    check(
      "nothing picked on Pay 2 Win",
      name,
      Object.values(picks).every((pick) => pick === "none")
    );
    check(
      "Pay 2 Win levels",
      name,
      (await readPayToWinLevel(game, "vials", "attempts")) ===
        save.p2w[2]![0] &&
        (await readPayToWinLevel(game, "vials", "rng")) === save.p2w[2]![1] &&
        (await readPayToWinLevel(game, "player", "speed")) ===
          save.p2w[3]![0] &&
        (await readPayToWinLevel(game, "player", "exp")) === save.p2w[3]![1]
    );
  } else {
    check("no Sigil", name, sigil === null);
  }

  const { page, rows } = await readCharacterList(game);
  if (tab === null) {
    check("no characters", name, page === null && rows.every((row) => !row));
    return;
  }
  check("character page", name, page === (/chars-right/.test(name) ? 2 : 1));
  const [, posts] = save.jobs;
  check(
    "characters' posts",
    name,
    rows.every((row, i) => {
      const post = posts[i + 6 * ((page ?? 1) - 1)];
      // The Save also holds a post for a place where the list shows nobody.
      return post === undefined || rows.slice(i).every((one) => one === "empty")
        ? row === "empty"
        : row !== null &&
            typeof row === "object" &&
            row.at === "sigil" &&
            row.sigil === Math.floor(post - 100);
    })
  );
};

const backend = startTestBackend();
for (const sitting of ["w636", "w654", "w654b"]) {
  // The first sitting has no Save of its own beside it.
  const saveOf = sitting === "w636" ? "w654" : sitting;
  const save: Saved = await Bun.file(
    join(folder, saveOf, "before.json")
  ).json();
  const files = readdirSync(join(folder, sitting, "frames")).sort();
  for (const file of files.filter((one) => one.endsWith(".png"))) {
    const name = `${sitting}/${basename(file, ".png")}`;
    const game = createFrameGame(
      backend,
      join(folder, sitting, "frames", file)
    );
    const { tab, pages, open } = await readAlchemy(
      game,
      save.pages.map((page) => page + 1)
    );
    const isAlchemy = !NOT_ALCHEMY.test(name) || CLOSED_PANEL.test(name);
    check("tab", name, tab === (isAlchemy ? tabOf(name) : null));
    if (tab === "brewing") {
      check("pages", name, !pages.includes(null));
    }
    if (tab === "brewing" || tab === "liquid") {
      const isOpen =
        name in OPENED || /14-cauldron$|16-liquid$|09-tag$/.test(name);
      check(
        isOpen ? "a panel is open" : "no panel is open",
        name,
        (await isWithoutPanel(game)) === !isOpen
      );
    }
    await checkPanels(game, name, save, tab);
    const opened = OPENED[name];
    check("open Bubble", name, (open?.flatIndex ?? undefined) === opened);
    if (!open) {
      continue;
    }
    const level =
      save.bubbles[Math.floor(open.flatIndex / 35)]![open.indexInCauldron]!;
    check("level", name, (await readLevel(game, open)) === level);
    const parts = await readPanelParts(game, open);
    const prices = await readPrices(game, open);
    const material = prices[0];
    check("price of the material", name, material !== null);
    const [liquid] = liquidCosts(open, level);
    check(
      "price of the liquid",
      name,
      prices.at(-1)?.need === shownAmount(liquid!.amount)
    );
    check(
      "button and colours agree",
      name,
      parts.upgrade ===
        (prices.some((price) => price?.short) ? "short" : "payable")
    );
    const isPrisma = save.prismaBubbles.includes(
      `${"_abc"[Math.floor(open.flatIndex / 35)]}${open.indexInCauldron},`
    );
    check(
      "prismatic",
      name,
      isPrismatic(open, parts, save.prisma > 0) === isPrisma
    );
    if (parts.fragments === "shown") {
      check(
        "fragments",
        name,
        (await readFragments(game, open)) === save.prisma
      );
    }
    const particle = await readParticlePart(game);
    if (parts.particle === "none") {
      check("no Particle part", name, open.flatIndex === 25);
      continue;
    }
    check("Particle button", name, parts.particle === "payable");
    check("Particle upgrades left", name, particle.left === save.particleLeft);
    // At these levels the material is at its highest cost, 1B.
    check(
      "price in particles",
      name,
      particle.particles?.need === shownAmount(particlePrice(open, 1e9) ?? 0) &&
        particle.particles.have === shownAmount(save.particles)
    );
    check(
      "price in liquid, at the top",
      name,
      particle.liquid?.need === shownAmount(liquid!.amount)
    );
  }
}
await backend.stop();

let failed = false;
for (const [what, { right, wrong }] of tally) {
  failed ||= wrong.length > 0;
  console.log(`${what}: ${right} of ${right + wrong.length}`, ...wrong);
}
process.exit(failed ? 1 : 0);
