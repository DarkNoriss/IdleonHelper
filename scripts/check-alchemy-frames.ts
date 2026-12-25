// Reads the whole Frames of the Alchemy sittings (#636, #654) and compares what
// they show with the Save of that time. The Frames show a real account, so they
// stay on the machine: this prints how many read right, never what they said.
//
//   bun scripts/check-alchemy-frames.ts <folder with w636, w654 and w654b>

import { readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { startTestBackend } from "../src/bun/game/test-backend";
import { createFrameGame } from "../src/bun/scripts/_shared/testing/frame-game";
import {
  type AlchemyTab,
  isPrismatic,
  readAlchemy,
  readFragments,
  readLevel,
  readPanelParts,
  readParticlePart,
  readPrices,
} from "../src/bun/scripts/world2/alchemy/alchemy-screen";
import { liquidCosts, particlePrice } from "../src/shared/alchemy/formulas";
import { shownAmount } from "../src/shared/alchemy/shown-amount";

type Saved = {
  bubbles: number[][];
  /** The page of each cauldron, from 0. */
  pages: number[];
  particles: number;
  particleLeft: number;
  prisma: number;
  prismaBubbles: string;
};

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
