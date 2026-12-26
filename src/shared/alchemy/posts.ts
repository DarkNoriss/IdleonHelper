/**
 * Where each character works in Alchemy: cauldrons while they have something
 * to brew, a liquid while Particle upgrades lack it, and else the Sigils that
 * are quickest to their next tier. Moving is free.
 * @see docs/game-data/alchemy.md#who-works-where
 */
import type { AlchemyPost, AlchemyWorker, SavedSigil } from "@/types/alchemy";
import type { JobState } from "./job";
import { CHARGING_CHARACTERS, missingCharge, SIGILS } from "./sigils";

export type PostsInput = {
  workers: readonly AlchemyWorker[];
  /** Whether each cauldron has nothing left to brew, and its places; null is
   *  unknown. */
  cauldrons: readonly { done: boolean | null; places: number | null }[];
  liquids: readonly {
    open: boolean;
    places: number | null;
    /** Particle upgrades were left over for lack of it. */
    short: boolean;
    /** Whether it holds a whole day's Particle upgrades. */
    holdsDay: boolean | null;
  }[];
  sigils: readonly SavedSigil[];
  /** Whether lab bonus 12 is on, without which no Sigil charges. The Save
   *  never proves it off, the fourth tab shows it. */
  sigilsCharge: boolean | null;
  /** How many go to each cauldron that is not done. */
  perCauldron: number;
  /** Characters that cannot be moved now: each keeps its place. */
  stays?: readonly number[];
};

export type PostMove = {
  character: number;
  from: AlchemyPost;
  to: AlchemyPost;
};

export type PostsPlan = JobState<
  "allPlaced" | "noLabBonus" | "workersUnread" | "labBonusUnread"
> & {
  /** Only who has to move. A full place must be left before it is taken. */
  moves: PostMove[];
};

const PLACES_AT_LEAST = 2;
const SIGIL_PLACES = 4;

/** The Sigils as they are once the fourth tab was open: it raises the full
 *  ones, one tier after the other. */
export const raisedSigils = (sigils: readonly SavedSigil[]): SavedSigil[] => {
  const raised: SavedSigil[] = [];
  for (const [place, saved] of sigils.entries()) {
    const before = raised[place - 1];
    const sigil = { ...saved, opened: [...saved.opened] };
    if (before && before.tier !== null) {
      sigil.opened[0] = before.tier >= 0;
    }
    while (missingCharge(place, sigil) === 0) {
      sigil.tier!++;
      if (sigil.tier === 0) {
        sigil.charge! -= SIGILS[place]!.charges[0]!;
      }
    }
    raised.push(sigil);
  }
  return raised;
};

const samePost = (a: AlchemyPost, b: AlchemyPost): boolean =>
  a === "none" || b === "none"
    ? a === b
    : (a.at === "cauldron" &&
        b.at === "cauldron" &&
        a.cauldron === b.cauldron) ||
      (a.at === "liquid" && b.at === "liquid" && a.liquid === b.liquid) ||
      (a.at === "sigil" && b.at === "sigil" && a.sigil === b.sigil);

type Worker = AlchemyWorker & { post: AlchemyPost };
type Room = { post: AlchemyPost; places: number };

/** The best Alchemy level first; at the same one who already is there. */
const bestFirst =
  (there: (worker: Worker) => boolean) =>
  (a: Worker, b: Worker): number =>
    (b.level ?? -1) - (a.level ?? -1) ||
    Number(there(b)) - Number(there(a)) ||
    a.character - b.character;

export const planPosts = (input: PostsInput): PostsPlan => {
  const { cauldrons, liquids, sigilsCharge, perCauldron } = input;
  // One whose post cannot be read is left alone.
  const known = input.workers.filter(
    (worker): worker is Worker => worker.post !== null
  );
  if (known.length === 0) {
    return { state: "unknown", because: "workersUnread", moves: [] };
  }
  const isStaying = ({ character }: Worker): boolean =>
    input.stays?.includes(character) ?? false;
  const to = new Map<number, AlchemyPost>(
    known.filter(isStaying).map(({ character, post }) => [character, post])
  );
  let free = known.filter((worker) => !isStaying(worker));
  const taken = (post: AlchemyPost): number =>
    [...to.values()].filter((one) => samePost(one, post)).length;

  /** Gives the rooms to the workers, who stay where they are if they can. */
  const settle = (workers: readonly Worker[], rooms: readonly Room[]) => {
    const isFull = ({ post, places }: Room) => taken(post) >= places;
    const waiting: Worker[] = [];
    for (const worker of workers) {
      const own = rooms.find(({ post }) => samePost(post, worker.post));
      if (own && !isFull(own)) {
        to.set(worker.character, own.post);
      } else {
        waiting.push(worker);
      }
    }
    for (const worker of waiting) {
      const room = rooms.find((one) => !isFull(one));
      if (room) {
        to.set(worker.character, room.post);
      }
    }
    free = free.filter(({ character }) => !to.has(character));
  };

  const keep = (post: AlchemyPost, places = Number.POSITIVE_INFINITY) =>
    settle(
      free.filter((worker) => samePost(worker.post, post)),
      [{ post, places }]
    );

  const brewing = cauldrons.flatMap(({ done, places }, cauldron): Room[] =>
    done === false
      ? [
          {
            post: { at: "cauldron", cauldron },
            places: places ?? PLACES_AT_LEAST,
          },
        ]
      : []
  );
  const staffed = (places: (room: Room) => number) =>
    brewing.map((room) => ({ ...room, places: places(room) }));
  const isBrewing = ({ post }: Worker) =>
    brewing.some((room) => samePost(room.post, post));
  const perEach = staffed(({ places }) => Math.min(places, perCauldron));
  settle([...free].sort(bestFirst(isBrewing)).slice(0, sum(perEach)), perEach);
  // One where it is not known who is needed keeps who it has.
  for (const [cauldron, { done }] of cauldrons.entries()) {
    if (done === null) {
      keep({ at: "cauldron", cauldron });
    }
  }

  for (const [liquid, one] of liquids.entries()) {
    if (!one.open || one.holdsDay === true) {
      continue;
    }
    const post: AlchemyPost = { at: "liquid", liquid };
    const places = one.places ?? PLACES_AT_LEAST;
    keep(post, places);
    if (one.short && taken(post) < places) {
      const [best] = [...free].sort(bestFirst(() => false));
      if (best) {
        settle([best], [{ post, places }]);
      }
    }
  }

  if (sigilsCharge === true) {
    const charging = free.filter(
      ({ character }) => character < CHARGING_CHARACTERS
    );
    settle(charging, sigilRooms(input.sigils, charging.length, taken));
  } else if (sigilsCharge === false) {
    settle([...free].sort(bestFirst(isBrewing)), brewing);
    settle(
      free,
      liquids.flatMap(({ open, places }, liquid): Room[] =>
        open
          ? [
              {
                post: { at: "liquid", liquid },
                places: places ?? PLACES_AT_LEAST,
              },
            ]
          : []
      )
    );
  }

  // Who has nothing better to do stays, but not in the place of one who has.
  const placesOf = (post: AlchemyPost): number =>
    post === "none"
      ? Number.POSITIVE_INFINITY
      : post.at === "sigil"
        ? SIGIL_PLACES
        : ((post.at === "cauldron"
            ? cauldrons[post.cauldron]
            : liquids[post.liquid]
          )?.places ?? PLACES_AT_LEAST);
  for (const { character, post } of free) {
    const isNeeded = known.some(
      (one) =>
        samePost(to.get(one.character) ?? "none", post) &&
        !samePost(one.post, post)
    );
    to.set(
      character,
      isNeeded && taken(post) >= placesOf(post) ? "none" : post
    );
  }

  const moves = known.flatMap(({ character, post }): PostMove[] => {
    const wanted = to.get(character)!;
    return samePost(wanted, post)
      ? []
      : [{ character, from: post, to: wanted }];
  });
  if (moves.length > 0) {
    return { state: "todo", because: null, moves };
  }
  return sigilsCharge === null
    ? { state: "unknown", because: "labBonusUnread", moves }
    : {
        state: "nothingToDo",
        because: sigilsCharge ? "allPlaced" : "noLabBonus",
        moves,
      };
};

const sum = (rooms: readonly Room[]): number =>
  rooms.reduce((all, { places }) => all + places, 0);

/** The Sigils with the least charge missing, as many places as needed. */
const sigilRooms = (
  sigils: readonly SavedSigil[],
  needed: number,
  taken: (post: AlchemyPost) => number
): Room[] => {
  const nearest = raisedSigils(sigils)
    .flatMap((sigil, place) => {
      const missing = missingCharge(place, sigil);
      return typeof missing === "number" ? [{ place, missing }] : [];
    })
    .sort((a, b) => a.missing - b.missing);
  const rooms: Room[] = [];
  let left = needed;
  for (const { place } of nearest) {
    if (left <= 0) {
      break;
    }
    const post: AlchemyPost = { at: "sigil", sigil: place };
    const others = taken(post);
    const more = Math.min(SIGIL_PLACES - others, left);
    if (more > 0) {
      rooms.push({ post, places: others + more });
      left -= more;
    }
  }
  return rooms;
};
