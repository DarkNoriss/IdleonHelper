// What the Minehead Script keeps across its Runs: the game it plays or left
// standing, that nothing is bought while the Hits do not fit the rules, and
// what the tabs showed that no Save holds, or none holds yet.

import { type OnDay, unreadAfter } from "@/shared/minehead/due";
import { mineCurrencyPerHourWith } from "@/shared/minehead/rules";
import { CLOUD_WRITE_INTERVAL_MS } from "@/shared/save-lag";
import type {
  MineheadMeasured,
  MineheadState,
  MineheadTriesSeen,
  UnfinishedMineheadGame,
} from "../../../../types/scripts";
import type { TileRead } from "./game-screen";
import type { Implied, TurnHit } from "./hit-check";

/** What the screen does not show of a game, and what it must still fit. */
export type RememberedGame = {
  opponent: number;
  hp: number;
  lives: number;
  /** In every Turn: more than the rules say once more were seen. */
  depthCharges: number;
  /** null before a Hit was seen. */
  measured: Implied | null;
  hits: readonly TurnHit[];
  squareSaves: number;
  /** Every Turn of it was played by the app, from the first on, and every Hit
   *  compared. */
  isWhole: boolean;
  /** Its Turns so far, this one included. */
  turns: number;
  turn: {
    /** Tiles that showed nothing after a click: square 166 may have saved. */
    silent: readonly number[];
    /** Whether that is certain of one of them. */
    isSaved: boolean;
    /** Tiles that were opened and could not be read. */
    unread: readonly (readonly [at: number, as: TileRead])[];
    /** Whether a click landed. */
    clicked: boolean;
    /** The tile clicked last, while no read has shown what became of it. */
    pending: number | null;
    buttonPresses: number;
    buttonUses: number;
    /** How many tiles were open; null when that Turn is over. */
    open: number | null;
  };
};

/** Where the published state is kept, so that a restart of the app neither
 *  lifts "buys nothing" nor hides an unfinished game. */
export type StateStore = {
  read: () => MineheadState;
  write: (state: MineheadState) => void;
};

export const NOTHING_KEPT: MineheadState = {
  unfinished: null,
  buyingStoppedAt: null,
  measured: null,
  triesSeen: null,
  unread: null,
  boughtOn: null,
};

/** What a Save that came says about how old the rest is. */
export type SaveCame = {
  /** The character in play, by its index; null when the Save does not say. */
  character: number | null;
  /** The game's clock, in seconds. */
  clock: number | null;
  /** When the app had it, epoch ms. */
  at: number;
};

export const createMineheadMemory = (
  publish: (state: MineheadState) => void,
  store: StateStore
) => {
  let game: RememberedGame | null = null;
  /** START was clicked, and no look has shown yet that no game came. */
  let isStartPressed = false;
  /** By the last Save. */
  let inPlay: number | null = null;
  /** Read when it is first needed. */
  let state: MineheadState | null = null;
  /** The levels after buys that a Save may not show yet. */
  let bought: {
    levels: readonly (number | null)[];
    /** The Mine Currency left then, no more than there is; null when it did
     *  not read. */
    currency: number | null;
    seenAt: number;
    saveClock: number | null;
  } | null = null;
  const now = (): MineheadState => (state ??= store.read());

  const tell = (): void => publish(now());
  const change = (changed: Partial<MineheadState>): void => {
    state = { ...now(), ...changed };
    store.write(state);
    tell();
  };
  const dropSeen = (): void =>
    change({
      measured: null,
      triesSeen: null,
      unread: null,
      boughtOn: null,
    });
  const buyingStoppedAt = (): number | null => now().buyingStoppedAt;
  const setStopped = (at: number | null): void => {
    if (buyingStoppedAt() !== at) {
      change({ buyingStoppedAt: at });
    }
  };

  return {
    /** All that is published. */
    state: now,
    game: () => game,
    remember: (now: RememberedGame): void => {
      game = now;
    },
    /** A game stands, as it was just seen. */
    stands: (seen: Omit<UnfinishedMineheadGame, "byApp">): void =>
      change({
        unfinished: {
          ...seen,
          byApp: now().unfinished?.byApp ?? isStartPressed,
        },
      }),
    /** The next game seen is the app's, also when the Run ends before it is. */
    pressesStart: (): void => {
      isStartPressed = true;
    },
    /** The game that was seen last still stands; what is known of it. */
    stillStands: (at: number): UnfinishedMineheadGame | null => {
      const { unfinished } = now();
      if (unfinished !== null) {
        change({ unfinished: { ...unfinished, seenAt: at } });
      }
      return now().unfinished;
    },
    /** It was seen for certain that one stands, or that none does. */
    saw: (stands: boolean, at: number): void => {
      const { unfinished } = now();
      if (!stands) {
        isStartPressed = false;
      }
      if (stands) {
        change({
          unfinished: {
            hp: null,
            lives: null,
            turn: null,
            byApp: isStartPressed,
            ...unfinished,
            seenAt: at,
          },
        });
      } else if (unfinished !== null || game !== null) {
        game = null;
        change({ unfinished: null });
      }
    },
    /** No game stands. */
    forgetGame: (): void => {
      game = null;
      isStartPressed = false;
      change({ unfinished: null });
    },
    buyingStoppedAt,
    stopBuying: (at: number): void => {
      if (buyingStoppedAt() === null) {
        setStopped(at);
      }
    },
    allowBuying: (): void => setStopped(null),
    measured: (): MineheadMeasured | null => now().measured,
    /** The Upgrades tab was read. */
    measure: (measured: MineheadMeasured): void => {
      const last = now().measured;
      const before = last?.character === measured.character ? last : null;
      change({
        measured: {
          ...measured,
          // A number that did not read this time stands
          currencyPerHour:
            measured.currencyPerHour ??
            (before == null || before.currencyPerHour === null
              ? null
              : mineCurrencyPerHourWith(
                  before.currencyPerHour,
                  before.account,
                  measured.account
                )),
          serverHp: measured.serverHp ?? before?.serverHp ?? null,
          serverCost: measured.serverCost ?? before?.serverCost ?? null,
        },
      });
    },
    triesSeen: (): MineheadTriesSeen | null => now().triesSeen,
    sawTries: (triesSeen: MineheadTriesSeen): void => change({ triesSeen }),
    unread: () => now().unread,
    /** A Run started no game, since these did not read. */
    couldNotRead: (numbers: readonly string[], day: OnDay): void =>
      change({ unread: unreadAfter(now().unread, numbers, day) }),
    /** Every number a game is started by was read. */
    couldRead: (): void => {
      if (now().unread !== null) {
        change({ unread: null });
      }
    },
    /** The levels of every upgrade once some were bought. */
    levelsBought: (seen: NonNullable<typeof bought>): void => {
      bought = seen;
    },
    /** The levels of the last buys, until a newer Save shows them. */
    levelsAhead: (): readonly (number | null)[] | null =>
      bought?.levels ?? null,
    /** The Mine Currency left after them, for as long. */
    currencyAhead: (): number | null => bought?.currency ?? null,
    /** A trip was made only to buy. */
    boughtOnly: (boughtOn: OnDay): void => change({ boughtOn }),
    /** From now on the Save says how many tries are left, when it is newer; and
     *  what was measured with another character is dropped. */
    saveCame: ({ character, clock, at }: SaveCame): void => {
      const { measured, triesSeen } = now();
      const before = measured?.character ?? inPlay;
      inPlay = character ?? inPlay;
      /** Whether this Save was written after something was seen, and is not the
       *  same one again, as after a start of the app. */
      const isAfter = (seen: { seenAt: number; saveClock: number | null }) =>
        at >= seen.seenAt + CLOUD_WRITE_INTERVAL_MS &&
        (clock === null || clock !== seen.saveClock);
      if (bought !== null && isAfter(bought)) {
        bought = null;
      }
      if (before !== null && character !== null && before !== character) {
        dropSeen();
      } else if (triesSeen !== null && isAfter(triesSeen)) {
        change({ triesSeen: null });
      }
    },
    /** Another character is in play than the one before. */
    otherCharacter: dropSeen,
    /** Another start of the game: its last minutes may be lost. */
    gameRestarted: (): void => {
      game = null;
      isStartPressed = false;
      bought = null;
      change({
        unfinished: null,
        triesSeen: null,
        unread: null,
        boughtOn: null,
      });
    },
    /** What a start of the app shows. */
    tell,
  } as const;
};

export type MineheadMemory = ReturnType<typeof createMineheadMemory>;
