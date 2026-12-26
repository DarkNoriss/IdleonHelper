// The `prisma` mode (#703): makes the Bubbles that the page named, and no
// others. It cannot be undone, so one click goes out for each, on a panel that
// reads as its own, and none is ever sent again: when it cannot be told what
// came of one, the job ends.

import { bubbleLabel } from "../../../../shared/alchemy/bubble-labels";
import { type Bubble, bubbleAt } from "../../../../shared/alchemy/bubbles";
import { FRAGMENTS_PER_PRISMA } from "../../../../shared/alchemy/prisma-order";
import {
  PRISMA_LEFT_OUT,
  whyNoPrisma,
} from "../../../../shared/alchemy/prisma-words";
import type { AlchemySettings } from "../../../../shared/alchemy/settings";
import type { AlchemyData } from "../../../../types/alchemy";
import { prismaPoint, readFragments, readPanelParts } from "./alchemy-screen";
import { type Prepare, runOnce } from "./job";
import type { AlchemyMemory } from "./memory";
import type { AnswerTo, PrismaRequest } from "./planning-job";
import {
  type Bubbles,
  CannotTell,
  createBubbles,
  type ModeDeps,
  openTab,
  readBrewing,
  SHORT_CLICK,
  steady,
  toBrewing,
  Unread,
} from "./way-in";

export type PrismaDeps = ModeDeps & {
  memory: AlchemyMemory;
  plan: (request: PrismaRequest) => Promise<AnswerTo<PrismaRequest>>;
};

const nameOf = (flatIndex: number): string => {
  const bubble = bubbleAt(flatIndex);
  return bubble ? bubbleLabel(bubble) : `unknown Bubble ${flatIndex}`;
};

type Planned = { alchemy: AlchemyData; answer: AnswerTo<PrismaRequest> };

const planNow = async (
  { memory, plan, save }: PrismaDeps,
  { prismaOrder: order }: AlchemySettings,
  named: readonly number[]
): Promise<Planned | string> => {
  const latest = save.latest();
  if (latest === null) {
    return "there is no Save any more";
  }
  const alchemy = memory.account(latest.save, memory.builtAt(latest));
  return alchemy === null
    ? "the Save holds no Alchemy"
    : { alchemy, answer: await plan({ ask: "prisma", alchemy, order, named }) };
};

/** "none" on the panel of a Bubble that is prismatic: the game draws the
 *  fragments on the others while the account holds any. */
type Row = { fragments: number } | "none";

const readRow = (
  deps: PrismaDeps,
  bubbles: Bubbles,
  bubble: Bubble,
  isDone?: (row: Row) => boolean
): Promise<Row> =>
  steady<Row>(
    deps,
    async () => {
      const screen = await readBrewing(deps, bubbles.pages());
      if (screen instanceof Unread) {
        return screen;
      }
      if (screen.open?.flatIndex !== bubble.flatIndex) {
        return new Unread("its panel");
      }
      // UPGRADE shows that nothing covers the foot of the panel.
      const { upgrade, fragments } = await readPanelParts(deps.game, bubble);
      if (upgrade === null || fragments === null) {
        return new Unread("the row of the fragments");
      }
      if (fragments === "none") {
        return "none";
      }
      const held = await readFragments(deps.game, bubble);
      return held === null
        ? new Unread("how many fragments are held")
        : { fragments: held };
    },
    isDone
  );

/** One by one; the first that cannot be told ends the job. */
const makeThem = async (
  deps: PrismaDeps,
  named: readonly Bubble[],
  made: Bubble[],
  sent: { bubble: Bubble | null }
): Promise<string> => {
  const { game, log, memory, now } = deps;
  const bubbles = createBubbles(deps);
  for (const bubble of named) {
    const name = bubbleLabel(bubble);
    // The game takes input in its order: once another tab shows, no click of
    // before can come late and open another Bubble.
    await openTab(deps, "liquid");
    await toBrewing(deps);
    await bubbles.open(bubble);
    const before = await readRow(deps, bubbles, bubble);
    if (before === "none") {
      log("info", `${name} is passed over: ${PRISMA_LEFT_OUT.done}`);
      memory.sawPrismatic(bubble.flatIndex, now());
      continue;
    }
    if (before.fragments < FRAGMENTS_PER_PRISMA) {
      return `${name} is not made: the game shows ${before.fragments} of ${FRAGMENTS_PER_PRISMA} fragments`;
    }
    sent.bubble = bubble;
    await game.click(prismaPoint(bubble), SHORT_CLICK);
    const after = await readRow(
      deps,
      bubbles,
      bubble,
      (row) => row === "none"
    ).catch((error: unknown) => {
      throw error instanceof CannotTell
        ? new CannotTell(`what came of the click: ${error.message}`)
        : error;
    });
    if (after !== "none") {
      throw new CannotTell("the click does not show");
    }
    sent.bubble = null;
    made.push(bubble);
    memory.sawPrismatic(bubble.flatIndex, now(), FRAGMENTS_PER_PRISMA);
  }
  return "all done";
};

/** The Bubbles `named`; "byOrder" is what the fragments pay for of the Prisma
 *  order as it stands now. */
export const prismaJob =
  (
    settings: AlchemySettings,
    named: readonly number[] | "byOrder"
  ): Prepare<PrismaDeps> =>
  async (deps) => {
    const { log } = deps;
    const planned = await planNow(
      deps,
      settings,
      named === "byOrder" ? [] : named
    );
    if (typeof planned === "string") {
      log("warn", `no Prisma bubble is made: ${planned}`);
      return { nothing: planned, isKnown: false };
    }
    const { alchemy, answer } = planned;
    const { make, leftOut } =
      named === "byOrder"
        ? { make: answer.byOrder?.make ?? [], leftOut: [] }
        : (answer.named ?? { make: [], leftOut: [] });
    for (const { flatIndex, why } of leftOut) {
      log(
        why === "done" ? "info" : "warn",
        `${nameOf(flatIndex)} is left out: ${PRISMA_LEFT_OUT[why]}`
      );
    }
    if (make.length === 0) {
      const nothing =
        whyNoPrisma(
          answer.byOrder,
          alchemy.prismaFragments,
          settings.prismaOrder
        ) ??
        (named.length === 0
          ? "the page named none, start it again"
          : "none of those the page named can be made");
      const isKnown = answer.byOrder !== null && answer.byOrder.unread === null;
      log(isKnown ? "info" : "warn", `no Prisma bubble is made: ${nothing}`);
      return { nothing, isKnown };
    }
    log("info", `to be made: ${make.map(bubbleLabel).join(", ")}`);
    const made: Bubble[] = [];
    const sent: { bubble: Bubble | null } = { bubble: null };
    let why = "it did not finish";
    let isCutShort = false;
    return {
      play: async (inside) => {
        try {
          why = await makeThem(inside, make, made, sent);
        } catch (error) {
          if (!(error instanceof CannotTell)) {
            throw error;
          }
          isCutShort = true;
          why = `it ended early, as something did not read: ${error.message}`;
          log("warn", why);
        }
      },
      report: () => {
        const names = made.map(bubbleLabel).join(", ");
        log(
          "info",
          `made ${made.length} Prisma bubble${made.length === 1 ? "" : "s"}${
            made.length > 0 ? ` (${names})` : ""
          }: ${why}`
        );
        if (sent.bubble !== null) {
          log(
            "warn",
            `look in the game whether ${bubbleLabel(sent.bubble)} is a Prisma bubble: a click was sent for it, and what came of it is not known`
          );
        }
        return {
          why: made.length > 0 ? `made ${names}: ${why}` : why,
          did: made.length,
          leftOut: Number(isCutShort),
          rose: [],
        };
      },
    };
  };

/** Makes the Bubbles `named`. Without one that can be made it says why and
 *  sends no input. */
export const runPrisma = (
  deps: PrismaDeps,
  settings: AlchemySettings,
  named: readonly number[]
): Promise<void> => runOnce(deps, prismaJob(settings, named));
