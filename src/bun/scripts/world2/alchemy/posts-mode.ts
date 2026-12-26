// The `posts` mode (#701): the fourth tab is opened, so that the full Sigils
// rise, and who works elsewhere than planned moves. Who works where is
// `planPosts`'s to say; it is asked again after each move, with what the list
// of characters showed.
//
// It spends nothing: a character can always be moved back.

import { parseParticleUpgrades } from "../../../../parsers/particle-upgrades";
import { POSTS_BECAUSE, postName } from "../../../../shared/alchemy/post-words";
import type { PostMove, PostsPlan } from "../../../../shared/alchemy/posts";
import {
  type AlchemySettings,
  wishesOf,
} from "../../../../shared/alchemy/settings";
import {
  CHARGING_CHARACTERS,
  HIGHEST_TIER,
  SIGILS,
} from "../../../../shared/alchemy/sigils";
import type {
  AlchemyData,
  AlchemyPost,
  AlchemyWorker,
} from "../../../../types/alchemy";
import { CHARACTERS_ON_PAGE } from "./character-list";
import { type Prepare, runOnce } from "./job";
import type { AlchemyMemory } from "./memory";
import { readOpenSigil } from "./pay-to-win-screen";
import type { AnswerTo, PostsRequest } from "./planning-job";
import {
  ClickUnseen,
  keepOffPanels,
  pageOfCharacter,
  pickStation,
  postKey,
  RowStays,
  sendCharacter,
  type Station,
  tabOfStation,
  turnList,
} from "./posts-screen";
import { CannotTell, type ModeDeps, openTab, steady, Unread } from "./way-in";

export type PostsDeps = ModeDeps & {
  memory: AlchemyMemory;
  plan: (request: PostsRequest) => Promise<AnswerTo<PostsRequest>>;
};

/** The game raises a full Sigil by one tier with each picture it draws of the
 *  fourth tab, and that one can take more than a second to show. */
const RAISES_MS = 1500;
/** Guess, far on the safe side: how much more a Sigil charges than the least
 *  that the Save proves. */
const MOST_OVER_LEAST = 20;
const HOUR_MS = 3_600_000;
const PLACES_AT_LEAST = 2;
const SIGIL_PLACES = 4;
/** Times one character is sent, before it is left out. */
const MOST_ON_ONE = 3;
/** Characters in a row that could not be told. */
const MOST_IN_DOUBT = 2;
/** Times the whole list is read after moves, before what it says is left. */
const MOST_ROUNDS = 3;

const times = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

// ── What there is to do ─────────────────────────────────────────────────────

type Situation = {
  alchemy: AlchemyData;
  plan: PostsPlan;
  sigilsCharge: boolean | null;
  /** Whether a full Sigil may wait for the fourth tab. */
  isSigilDue: boolean;
};

/** Whether a Sigil may be full by now: the Save proves the least rate only. */
const isSigilDue = (
  { sigils, sigilRate, workers }: AlchemyData,
  hours: number,
  areRaised: boolean
): boolean =>
  sigils.some(({ tier, charge, opened }, place) => {
    if (tier === null || charge === null) {
      return true;
    }
    const next = tier + 1;
    if (next > HIGHEST_TIER || opened[next] === false) {
      return false;
    }
    const missing = SIGILS[place]!.charges[next]! - charge;
    if (missing <= 0) {
      // One that is still full after a look at the tab is not opened.
      return !areRaised;
    }
    const charging = workers.filter(
      ({ character, post }) =>
        character < CHARGING_CHARACTERS &&
        (post === null || postKey(post) === `sigil ${place}`)
    ).length;
    return missing <= charging * hours * sigilRate.atLeast * MOST_OVER_LEAST;
  });

/** `stays` are left where they are: the list does not tell where that is. */
const planNow = async (
  { memory, now, plan, save }: PostsDeps,
  settings: AlchemySettings,
  stays: ReadonlySet<number> = new Set()
): Promise<Situation | string> => {
  const latest = save.latest();
  if (latest === null) {
    return "there is no Save any more";
  }
  const builtAt = memory.builtAt(latest);
  const alchemy = memory.account(latest.save, builtAt);
  if (alchemy === null) {
    return "the Save holds no Alchemy";
  }
  const sigilsCharge = memory.sigilsCharge(builtAt) ?? alchemy.sigilsCharge;
  return {
    alchemy,
    sigilsCharge,
    isSigilDue: isSigilDue(
      alchemy,
      Math.max(0, now() - builtAt) / HOUR_MS,
      memory.areSigilsRaised(builtAt)
    ),
    plan: await plan({
      ask: "posts",
      alchemy,
      wishes: wishesOf(settings),
      particleUpgradesADay: parseParticleUpgrades(latest.save).aDay,
      sigilsCharge,
      stays: [...stays],
    }),
  };
};

/** Which move can be made now. */
type Step = { character: number; from: AlchemyPost; to: Station };

const placesOf = (
  { cauldrons, liquids }: AlchemyData,
  station: Station
): number => {
  if (station.at === "sigil") {
    return SIGIL_PLACES;
  }
  if (station.at === "cauldron") {
    return cauldrons[station.cauldron]?.places ?? PLACES_AT_LEAST;
  }
  const liquid = liquids[station.liquid];
  return liquid === null || liquid === undefined || liquid === "locked"
    ? 0
    : (liquid.places ?? PLACES_AT_LEAST);
};

/** Everywhere a character can be sent, Sigils first. */
const allStations = ({
  alchemy: { sigils, cauldrons, liquids },
  sigilsCharge,
}: Situation): Station[] => [
  // The game lets one be picked once the one before it is found.
  ...(sigilsCharge === true
    ? sigils.flatMap((_, sigil): Station[] =>
        sigil === 0 || (sigils[sigil - 1]!.tier ?? -1) >= 0
          ? [{ at: "sigil", sigil }]
          : []
      )
    : []),
  ...liquids.map((_, liquid): Station => ({ at: "liquid", liquid })),
  ...cauldrons.map((_, cauldron): Station => ({ at: "cauldron", cauldron })),
];

/**
 * The next move into a free place. A place that is taken by one who has to
 * leave it as well is made free by sending that one somewhere else first: a
 * click that takes a character off is never sent.
 */
export const nextStep = (
  situation: Situation,
  leftOut: ReadonlySet<number>,
  last: Station | null,
  /** By `postKey`: more is taken there than the list shows. */
  full: ReadonlySet<string> = new Set()
): Step | null => {
  const { alchemy, plan } = situation;
  const moves = plan.moves.filter(({ character }) => !leftOut.has(character));
  const taken = (station: Station): number =>
    alchemy.workers.filter(
      ({ post }) => post !== null && postKey(post) === postKey(station)
    ).length;
  const isFree = (station: Station) =>
    !full.has(postKey(station)) && taken(station) < placesOf(alchemy, station);

  const open = moves.filter(
    (move): move is PostMove & Step => move.to !== "none" && isFree(move.to)
  );
  // The fewest clicks: what is picked first, then what is on the same tab.
  const near = ({ to }: Step): number =>
    last === null
      ? 0
      : postKey(to) === postKey(last)
        ? 2
        : tabOfStation(to) === tabOfStation(last)
          ? 1
          : 0;
  const [step] = open.toSorted((a, b) => near(b) - near(a));
  if (step) {
    return step;
  }
  const wanted = new Set(
    moves.flatMap(({ to }) => (to === "none" ? [] : [postKey(to)]))
  );
  const blocker = moves.find(
    ({ from, to }) => to === "none" || wanted.has(postKey(from))
  );
  const spot = allStations(situation).find(
    (station) => isFree(station) && !wanted.has(postKey(station))
  );
  return blocker && spot
    ? { character: blocker.character, from: blocker.from, to: spot }
    : null;
};

// ── In the game ─────────────────────────────────────────────────────────────

/** Reads where everybody works, off every page of the list. A row that does not
 *  read changes nothing that is known: that character stays where it is until
 *  a later look tells. It says where the list differs from `before`: should
 *  most rows do, then the list has not the order of the Save. */
const readPosts = async (
  deps: PostsDeps,
  characters: readonly number[],
  unread: Set<number>,
  before: readonly AlchemyWorker[] = []
): Promise<Map<number, AlchemyPost>> => {
  const { log, memory, now } = deps;
  const listed = new Map<number, AlchemyPost>();
  const pages = [...new Set(characters.map(pageOfCharacter))];
  for (const page of pages) {
    const { rows, sigilsCharge } = await turnList(deps, page);
    if (sigilsCharge !== null) {
      memory.sawSigilsCharge(sigilsCharge, now());
    }
    for (const character of characters) {
      if (pageOfCharacter(character) === page) {
        const row = rows[character % CHARACTERS_ON_PAGE] ?? null;
        if (row === null || row === "empty") {
          log(
            "warn",
            `character ${character + 1} is left alone: ${row === null ? "its row does not read" : "the list does not show it"}`
          );
        }
        if (row === null) {
          unread.add(character);
          continue;
        }
        unread.delete(character);
        const post = before.find((one) => one.character === character)?.post;
        if (post && row !== "empty" && postKey(row) !== postKey(post)) {
          log(
            "info",
            `the list has character ${character + 1} at ${postName(row)}, the Save at ${postName(post)}`
          );
        }
        memory.sawPost(character, row === "empty" ? null : row, now());
        if (row !== "empty") {
          listed.set(character, row);
        }
      }
    }
  }
  return listed;
};

/** Opens the fourth tab for as long as the full Sigils need to rise. */
const raiseSigils = async (deps: PostsDeps): Promise<void> => {
  const { game, log, memory, now, wait } = deps;
  await openTab(deps, "payToWin");
  try {
    const open = await steady(
      deps,
      async () => (await readOpenSigil(game)) ?? new Unread("the Sigils")
    );
    if (typeof open !== "number") {
      memory.sawSigilsCharge(open !== "off", now());
    }
  } catch (error) {
    if (!(error instanceof CannotTell)) {
      throw error;
    }
    log("warn", error.message);
  }
  await wait(RAISES_MS);
  memory.raisedSigils(now());
};

type Moved = Map<number, { from: AlchemyPost; to: AlchemyPost }>;

const moveThem = async (
  deps: PostsDeps,
  settings: AlchemySettings,
  characters: readonly number[],
  unread: Set<number>,
  moved: Moved,
  leftOut: Set<number>
): Promise<string> => {
  const { log, memory, now } = deps;
  const full = new Set<string>();
  /** Clicked, without a sight of what it did, by where they stood. */
  const unseen = new Map<number, AlchemyPost>();
  const tries = new Map<number, number>();
  let inDoubt = 0;
  let picked: Station | null = null;

  const move = async ({ character, from, to }: Step): Promise<void> => {
    const count = (tries.get(character) ?? 0) + 1;
    tries.set(character, count);
    if (count > MOST_ON_ONE) {
      throw new CannotTell(`it was sent ${count - 1} times already`);
    }
    if (picked === null || postKey(picked) !== postKey(to)) {
      picked = null;
      await pickStation(deps, to);
      picked = to;
    }
    const { post, clicks } = await sendCharacter(deps, character, from, to);
    memory.sawPost(character, post, now());
    if (clicks === 0 && !moved.has(character)) {
      log(
        "info",
        `character ${character + 1} was not clicked: the list has it at ${postName(post)}, not at ${postName(from)}`
      );
    } else if (postKey(post) !== postKey(from)) {
      moved.set(character, {
        from: moved.get(character)?.from ?? from,
        to: post,
      });
    }
  };

  let hasMoved = false;
  for (let round = 1; ;) {
    const situation = await planNow(deps, settings, unread);
    if (typeof situation === "string") {
      return situation;
    }
    const { plan } = situation;
    const step = nextStep(situation, leftOut, picked, full);
    if (step === null) {
      if (hasMoved && round < MOST_ROUNDS) {
        // A click that came late may have changed a row after it was read.
        round++;
        hasMoved = false;
        const listed = await readPosts(deps, characters, unread);
        for (const [character, from] of unseen) {
          const to = listed.get(character);
          if (to) {
            unseen.delete(character);
            moved.set(character, {
              from: moved.get(character)?.from ?? from,
              to,
            });
          }
        }
        continue;
      }
      if (unseen.size > 0) {
        return `the click on ${times(unseen.size, "character")} went out, but the list does not read what it did`;
      }
      return plan.moves.length > 0
        ? `${times(plan.moves.length, "character")} could not be moved`
        : unread.size > 0
          ? `${times(unread.size, "character")} stayed, as the list does not read there`
          : plan.because === null
            ? "all done"
            : POSTS_BECAUSE[plan.because];
    }
    hasMoved = true;
    try {
      await move(step);
      inDoubt = 0;
    } catch (error) {
      if (!(error instanceof CannotTell)) {
        throw error;
      }
      picked = null;
      leftOut.add(step.character);
      log(
        "warn",
        `leave character ${step.character + 1} out: ${error.message}`
      );
      if (error instanceof ClickUnseen) {
        unseen.set(step.character, step.from);
      }
      if (
        error instanceof RowStays &&
        (unread.size > 0 ||
          situation.alchemy.workers.some(({ post }) => post === null))
      ) {
        // Where one works is not known: it may have the last place there.
        full.add(postKey(step.to));
        continue;
      }
      inDoubt++;
      if (inDoubt === MOST_IN_DOUBT) {
        throw new Error(
          `${times(inDoubt, "character")} in a row could not be moved`,
          { cause: error }
        );
      }
    }
  }
};

/** The look at the fourth tab, and who works where: Alchemy Auto plays them at
 *  two places in its order. */
export type PostsHalf = "sigils" | "characters";
const BOTH: readonly PostsHalf[] = ["sigils", "characters"];

/** The full Sigils, and who works elsewhere than planned. */
export const postsJob =
  (
    settings: AlchemySettings,
    halves: readonly PostsHalf[] = BOTH
  ): Prepare<PostsDeps> =>
  async (deps) => {
    const { log } = deps;
    const has = (half: PostsHalf) => halves.includes(half);
    const first = await planNow(deps, settings);
    if (typeof first === "string") {
      log("warn", `no character moves: ${first}`);
      return { nothing: first, isKnown: false };
    }
    const { alchemy, plan, sigilsCharge, isSigilDue: isDue } = first;
    if (plan.because === "workersUnread") {
      const nothing = POSTS_BECAUSE.workersUnread;
      log("warn", `no character moves: ${nothing}`);
      return { nothing, isKnown: false };
    }
    if (
      plan.moves.length === 0 &&
      !(has("sigils") && isDue) &&
      sigilsCharge !== null
    ) {
      const because =
        plan.because === null
          ? "nothing is planned"
          : POSTS_BECAUSE[plan.because];
      const nothing = has("sigils")
        ? `no Sigil can be full yet: ${because}`
        : because;
      log(
        "info",
        `no character moves${has("sigils") ? ", and" : ":"} ${nothing}`
      );
      return { nothing, isKnown: true };
    }
    const characters = alchemy.workers.map(({ character }) => character);
    const moved: Moved = new Map();
    const leftOut = new Set<number>();
    const unread = new Set<number>();
    let looks = 0;
    let why = "it did not finish";
    return {
      play: async (opened) => {
        const inside = keepOffPanels(opened);
        if (has("sigils")) {
          await raiseSigils(inside);
          looks++;
          why = "the fourth tab was open, which raises the full Sigils";
        }
        if (has("characters")) {
          why = "it did not finish";
          await readPosts(inside, characters, unread, alchemy.workers);
          why = await moveThem(
            inside,
            settings,
            characters,
            unread,
            moved,
            leftOut
          );
          looks++;
        }
      },
      report: () => {
        const all = [...moved]
          .filter(([, { from, to }]) => postKey(from) !== postKey(to))
          .map(
            ([character, { from, to }]) =>
              `character ${character + 1} from ${postName(from)} to ${postName(to)}`
          );
        const stayed = leftOut.size + unread.size;
        const count = `moved ${times(all.length, "character")}`;
        log(
          "info",
          has("characters")
            ? `${count}${all.length > 0 ? ` (${all.join("; ")})` : ""}: ${why}`
            : `the Sigils: ${why}`
        );
        return {
          why: has("characters") ? `${count}: ${why}` : why,
          // With nobody left out, a look at the list is all there was to do.
          did: stayed > 0 ? all.length : looks,
          leftOut: stayed,
          rose: [],
        };
      },
    };
  };

/** Raises the full Sigils and moves who works elsewhere than planned. Without
 *  a reason for either it says why and sends no input. */
export const runPosts = (
  deps: PostsDeps,
  settings: AlchemySettings
): Promise<void> => runOnce(deps, postsJob(settings));
