// The Sushi Station shop on screen (#209, #217, #239): the UPGRADE tab, the
// Research gate read from its first "RESEARCH LV N REQUIRED" banner, and
// purchases confirmed by the row's `Lv` text changing. Which rows are on
// screen is read from the scrollbar handle before each look and click (#276).
// Shopping happens only between Bursts (the board is parked): the tab covers
// the Board.
//
// Geometry from the #209 Frames: 46 rows in shop order, 6 in view at 61 px
// pitch (row centres y 95..400), UPGRADE at x 659, `Lv N` centred near
// (550, row y - 7). The scrollbar's mapping is the game's own (#244).

import { upgLvReq, upgradeOwned } from "@/parsers/sushi-station-formulas";
import type { UpgradeOverlay } from "@/shared/sushi/overlay";
import {
  applyPick,
  candidateFor,
  decideAmong,
  decideUpgrade,
  idAt,
  type ResearchGate,
  researchGateFromBanner,
  researchGateFromSave,
  reserveOf,
  rowState,
  SHOP_ROWS,
  type Shop,
  type ShopDecision,
  shopFromSave,
  type UpgradePick,
  type UpgradeTerm,
  upgradeCandidates,
  upgradeName,
} from "@/shared/sushi/upgrades";
import type { SushiUpgradeBuy } from "@/types/scripts";
import type { SushiStationData } from "@/types/sushi-station";
import type {
  Game,
  Point,
  ReadSlotsRequest,
  SlotsRead,
  Target,
} from "../../../game/game";
import {
  type CancellationToken,
  delay,
} from "../../../utils/cancellation-token";
import { TIER_LABEL } from "./board-reader";
import { returnToSushi, type StationLog, switchTab } from "./station";
import { SUSHI_PATH } from "./sushi-station-constants";

export const SHOP_VISIBLE_ROWS = 6;
export const SHOP_MAX_TOP_ROW = SHOP_ROWS - SHOP_VISIBLE_ROWS;
export const SHOP_FIRST_ROW_Y = 95;
export const SHOP_ROW_PITCH = 61;
export const UPGRADE_BUTTON_X = 659;
/**
 * The scrollbar, from the game's code (N.js, #244): while the mouse holds it
 * the handle goes to game y `clamp(handleTop, handleBottom, mouseY - grab)`
 * and the top row is `floor(SHOP_MAX_TOP_ROW * (handle - handleTop) /
 * handleSpan)`. A Frame's y is the game's plus `frameY` (the title bar).
 */
export const SHOP_SCROLLBAR = {
  x: 725,
  handleTop: 36,
  handleBottom: 379,
  handleSpan: 343,
  grab: 11,
  frameY: 32,
} as const;
/** Time the scrollbar handle takes to settle (the old upgrader's). */
export const SCROLL_SETTLE_MS = 250;
/** Clicks on the scrollbar for one row at most before the visit stops (#276). */
export const SCROLL_ATTEMPTS = 3;

/**
 * The scrollbar handle (#276), cut from the #244 Frames. Its Sighting's
 * centre is where a click puts the handle: the click's y, offline on every
 * recorded scroll. The region keeps the orange UPGRADE buttons out.
 */
export const SCROLL_HANDLE: Target = {
  image: `${SUSHI_PATH}/scroll_handle`,
  region: { x: 712, y: 60, width: 28, height: 385 },
};

/** The top row the handle shows when its Sighting's centre is at Frame y `frameY`. */
export const topRowAtHandle = (frameY: number): number => {
  const b = SHOP_SCROLLBAR;
  const handle = Math.max(
    b.handleTop,
    Math.min(b.handleBottom, Math.floor(frameY - b.frameY - b.grab))
  );
  return Math.floor((SHOP_MAX_TOP_ROW * (handle - b.handleTop)) / b.handleSpan);
};
/** How long a purchase's `Lv` text has to change. */
export const PURCHASE_CONFIRM_MS = 1000;
/**
 * How long one visit buys at most (#244): a rich account keeps buying the
 * best pick, re-scored after each confirmed level, until nothing fits or
 * this is up (about 0.6 s a purchase live, so some 500 levels).
 */
export const SHOP_VISIT_MS = 5 * 60_000;
/** Clicks on UPGRADE in one visit at most: a guard, the time bound ends a visit first. */
export const MAX_SHOP_CLICKS = 2000;
/** Scrolls the banner search makes before it trusts the Save. */
const MAX_BANNER_SCROLLS = 10;

/** The banner a Research-locked row shows instead of its name ("REQUIRED", #209). */
export const RESEARCH_BANNER: Target = {
  image: `${SUSHI_PATH}/research_required`,
};
/** The banner's centre sits this far below its row's centre. */
const BANNER_DY = 11;

/**
 * Doubler mode on (spec #227 story 24): no template yet (no account seen with
 * a Menagerie Sushi doubler). The Script checks it only when this asset exists.
 */
export const DOUBLER_MODE_ON: Target = {
  image: `${SUSHI_PATH}/doubler_mode_on`,
};

export const rowY = (visibleRow: number): number =>
  SHOP_FIRST_ROW_Y + visibleRow * SHOP_ROW_PITCH;

/** The top row that shows `position`: the row itself, or the last page. */
export const topRowFor = (position: number): number =>
  Math.max(0, Math.min(position, SHOP_MAX_TOP_ROW));

/** Where a click on the scrollbar puts `topRow` on top: the middle of that row's handle band. */
export const scrollPoint = (topRow: number): Point => {
  const b = SHOP_SCROLLBAR;
  // The last row needs the handle at the very bottom: aim a little past it (clamped).
  const handle =
    topRow >= SHOP_MAX_TOP_ROW
      ? b.handleBottom + 4
      : b.handleTop + ((topRow + 0.5) * b.handleSpan) / SHOP_MAX_TOP_ROW;
  return { x: b.x, y: Math.round(handle + b.grab + b.frameY) };
};

export const upgradeButton = (visibleRow: number): Point => ({
  x: UPGRADE_BUTTON_X,
  y: rowY(visibleRow),
});

/** One readSlots on a visible row's `Lv` text: only its bright-pixel mask is used. */
export const lvRequest = (visibleRow: number): ReadSlotsRequest => ({
  positions: [{ x: 550, y: rowY(visibleRow) - 7 }],
  label: TIER_LABEL,
  sample: { x: 0, y: 0 },
  region: { width: 80, height: 14, brightV: 200 },
});

/** The visible rows (0-5) a banner look's Sightings sit on. */
export const bannerRows = (sightings: readonly { point: Point }[]): number[] =>
  [
    ...new Set(
      sightings.map((s) =>
        Math.round((s.point.y - BANNER_DY - SHOP_FIRST_ROW_Y) / SHOP_ROW_PITCH)
      )
    ),
  ].sort((a, b) => a - b);

export type ShopRun = {
  game: Game;
  token: CancellationToken;
  log: StationLog;
  now: () => number;
  /** The Save's station and when it was received. */
  station: SushiStationData;
  receivedAt: number;
  overlay: UpgradeOverlay;
  reserveHours: number;
  /** The `upgrade` mode's one-shot list; absent: Auto's own picks. */
  list?: readonly SushiUpgradeBuy[];
  /** Doubler mode's Target, or null when there is no template for it. */
  doubler: Target | null;
  /** Gains on top of bucks and Progress for Auto's picks: the Knowledge rate's term (#253). */
  extraTerms?: readonly UpgradeTerm[];
  /** The best Combo Auto made since the Save, when higher (#264): bucks per hour carry its multi. */
  bestCombo?: number;
  /** Waits between tries for the SUSHI tab; tests pass a no-op. */
  pause?: (ms: number) => Promise<void>;
};

export type ShopResult = {
  readonly purchases: number;
  /** Rows a click did not change, each clicked once. */
  readonly refused: number;
  /** Bucks the confirmed purchases cost, by the Save's prices. */
  readonly spent: number;
  /** The confirmed purchases in order: upgrade id and the level it reached. */
  readonly bought: readonly { id: number; level: number }[];
  /**
   * Bucks the screen showed the count to be short by: a click the count could
   * pay for changed nothing, with no banner or max to explain it, so the bucks
   * are below that cost (#244 live: the Save trailed and Auto clicked 16 rows
   * a Cycle for five Cycles). 0 when every refusal had another reason.
   */
  readonly shortfall: number;
  /**
   * The Research gate this visit read from a banner (#305): the first locked
   * row, `SHOP_ROWS` when none is locked. Null when the gate came from the
   * Save (no banner seen, the banners did not settle, the list was lost) or
   * the visit stopped before the banners.
   */
  readonly gateRead: GateRead | null;
  /**
   * The SUSHI tab showed when the visit ended, confirmed by its icon, also
   * after an UPGRADE tab that did not open (#314). False: Auto stops the
   * Cycle rather than act on a screen that is not the Board.
   */
  readonly backOnSushi: boolean;
};

/** The Research gate as a visit read it from the banners (#305). */
export type GateRead = { readonly firstLocked: number };

/**
 * How long a remembered Research gate is trusted (#305): the gate is the
 * active character's Research, and Auto reads that from the screen only, so a
 * character switch is only seen there. A visit costs seconds. An older
 * gate is read again only when a row it locks would be bought (#318).
 */
export const SHOP_GATE_REFRESH_MS = 60 * 60_000;

/** The Research gate Auto remembers from its last visit's banner (#305). */
export type RememberedGate = {
  readonly firstLocked: number;
  /** The Save's Research level (max over characters) at that visit. */
  readonly saveResearch: number;
  readonly at: number;
};

/** What Auto remembers after a visit: the banner's gate, or nothing. */
export const rememberGate = (
  read: GateRead | null,
  station: Pick<SushiStationData, "researchByCharacter">,
  at: number
): RememberedGate | null =>
  read === null
    ? null
    : {
        firstLocked: read.firstLocked,
        saveResearch: researchGateFromSave(station).level,
        at,
      };

/**
 * The Shop a visit scores its picks on (#305): the Save's levels with the
 * overlay laid over, the station's bucks less `spent`, and `gate`. The visit
 * and Auto's pre-check both build it here, so they cannot drift apart.
 */
export const shopAt = (
  run: Pick<
    ShopRun,
    "station" | "overlay" | "receivedAt" | "log" | "bestCombo"
  >,
  gate: ResearchGate,
  spent = 0
): Shop => ({
  ...shopFromSave(
    run.station,
    run.overlay.levels(
      { levels: run.station.upgradeLevels, receivedAt: run.receivedAt },
      run.log
    ),
    run.bestCombo
  ),
  bucks: run.station.bucks - spent,
  gate,
});

/** Auto's pick on `shop`, with the run's reserve and terms: the visit's and the pre-check's. */
const autoDecision = (
  run: Pick<ShopRun, "reserveHours" | "extraTerms">,
  shop: Shop,
  exclude: ReadonlySet<number> = new Set()
): ShopDecision =>
  decideUpgrade(shop, {
    reserveHours: run.reserveHours,
    exclude,
    ...(run.extraTerms === undefined ? {} : { extraTerms: run.extraTerms }),
  });

/** Whether a visit opens the UPGRADE tab, and why: one log line before it (#318). */
export type ShopPreCheck = {
  readonly visit: boolean;
  readonly why: string;
};

/**
 * The first gate wider than the remembered one on which Auto's pick is a buy
 * (#318), or null. Each wider gate opens rows `firstLocked..k-1`; the rows
 * are scored once on the fully open shop, and a gate's candidates are the
 * ones above its first locked row (a candidate's score does not depend on
 * the gate).
 */
const widerGateBuy = (
  run: ShopRun,
  firstLocked: number
): { firstLocked: number; decision: ShopDecision } | null => {
  const open = shopAt(run, researchGateFromBanner(SHOP_ROWS));
  const options = {
    reserveHours: run.reserveHours,
    ...(run.extraTerms === undefined ? {} : { extraTerms: run.extraTerms }),
  };
  const all = upgradeCandidates(open, options);
  for (let k = firstLocked + 1; k <= SHOP_ROWS; k++) {
    const decision = decideAmong(
      { ...open, gate: researchGateFromBanner(k) },
      all.filter((c) => c.position < k),
      options
    );
    if (decision.kind === "buy") {
      return { firstLocked: k, decision };
    }
  }
  return null;
};

/**
 * Before a visit (#305): the visit's own first decision, made on the gate the
 * last visit read, without opening the tab. A visit happens for a buy-list,
 * no gate remembered, a Save whose Research rose since, or a pick the bucks
 * can buy. A gate older than `SHOP_GATE_REFRESH_MS` is read again only when
 * a wider gate would make a buy (#318): a character switch can lock rows or
 * open them, and only opened rows can add a buy.
 */
export const shopPreCheck = (
  run: ShopRun,
  gate: RememberedGate | null
): ShopPreCheck => {
  if (run.list !== undefined) {
    return { visit: true, why: "a buy-list" };
  }
  if (gate === null) {
    return { visit: true, why: "no Research gate remembered" };
  }
  const minutes = Math.round((run.now() - gate.at) / 60_000);
  const saveResearch = researchGateFromSave(run.station).level;
  if (saveResearch > gate.saveResearch) {
    return {
      visit: true,
      why: `the Save's Research rose from ${gate.saveResearch} to ${saveResearch} since the gate was read ${minutes} min ago`,
    };
  }
  const d = autoDecision(
    run,
    shopAt(run, researchGateFromBanner(gate.firstLocked))
  );
  if (d.kind === "buy") {
    return {
      visit: true,
      why: `${d.reason}, on the Research gate read ${minutes} min ago (${amount(run.station.bucks)} bucks counted)`,
    };
  }
  if (run.now() - gate.at < SHOP_GATE_REFRESH_MS) {
    return {
      visit: false,
      why: `${d.reason}; Research gate read ${minutes} min ago, the UPGRADE tab stays shut`,
    };
  }
  const wider = widerGateBuy(run, gate.firstLocked);
  if (wider === null) {
    return {
      visit: false,
      why: `${d.reason}; Research gate read ${minutes} min ago, and no row it locks would be bought either: the UPGRADE tab stays shut`,
    };
  }
  return {
    visit: true,
    why: `Research gate read ${minutes} min ago, and Research ${upgLvReq(wider.firstLocked - 1)} would open a buy: ${wider.decision.reason}; the gate is read again`,
  };
};

/**
 * After a refused click the count could pay for, the bucks counted as this
 * share of its cost: below it, so the same row is not picked again.
 */
export const BELOW_COST = 0.999;

const amount = (n: number): string =>
  Math.abs(n) >= 1e6 ? n.toExponential(2) : `${Math.round(n)}`;

/**
 * The view of the shop list: which row is on top, read from the scrollbar
 * handle every time (#276: a remembered top row was wrong once, and a click
 * on row 41's UPGRADE bought row 1).
 */
const createShopView = (
  game: Game,
  token: CancellationToken,
  log: StationLog
) => {
  const seen = async (): Promise<number | null> => {
    const handle = (await game.look(SCROLL_HANDLE))[0];
    return handle === undefined ? null : topRowAtHandle(handle.point.y);
  };
  return {
    /**
     * True once `topRow` is on top, after SCROLL_ATTEMPTS clicks at most;
     * false (logged: the visit stops) when the list does not follow.
     */
    scrollTo: async (topRow: number): Promise<boolean> => {
      let top = await seen();
      let clicks = 0;
      while (top !== topRow && clicks < SCROLL_ATTEMPTS) {
        await game.click(scrollPoint(topRow));
        clicks++;
        await delay(SCROLL_SETTLE_MS, token);
        top = await seen();
      }
      const shown = top === null ? "no scrollbar handle" : `row ${top} on top`;
      if (top !== topRow) {
        log(
          "error",
          `stop shopping — the list shows ${shown} after ${clicks} clicks on the scrollbar for row ${topRow}; no UPGRADE is clicked on a list whose rows are not known`
        );
        return false;
      }
      if (clicks > 1) {
        log(
          "warn",
          `row ${topRow} on top after ${clicks} clicks on the scrollbar — the list did not follow the first`
        );
      }
      return true;
    },
  };
};

type ShopView = ReturnType<typeof createShopView>;

/**
 * The first Research-locked row, from the banners: start where the Save's
 * Research says it is, scroll up while the top row shows one, jump to the
 * last page when none shows. Null when the search does not settle; `lost`
 * when the list would not show the row wanted (logged by the view).
 */
const readFirstLocked = async (
  game: Game,
  view: ShopView,
  expected: number
): Promise<number | null | "lost"> => {
  let topRow = topRowFor(Math.max(0, expected - 1));
  for (let i = 0; i < MAX_BANNER_SCROLLS; i++) {
    if (!(await view.scrollTo(topRow))) {
      return "lost";
    }
    const rows = bannerRows(await game.look(RESEARCH_BANNER));
    const first = rows[0];
    if (first === undefined) {
      if (topRow === SHOP_MAX_TOP_ROW) {
        return SHOP_ROWS;
      }
      topRow = SHOP_MAX_TOP_ROW;
      continue;
    }
    if (first > 0 || topRow === 0) {
      return topRow + first;
    }
    topRow = Math.max(0, topRow - (SHOP_VISIBLE_ROWS - 1));
  }
  return null;
};

const expectedFirstLocked = (level: number): number => {
  for (let p = 0; p < SHOP_ROWS; p++) {
    if (upgLvReq(p) > level) {
      return p;
    }
  }
  return SHOP_ROWS;
};

const turnDoublerOff = async (
  game: Game,
  doubler: Target | null,
  log: StationLog
): Promise<boolean> => {
  if (doubler === null) {
    return true;
  }
  const on = await game.look(doubler);
  if (on[0] === undefined) {
    return true;
  }
  await game.click(on[0].point);
  if ((await game.look(doubler)).length > 0) {
    log("error", "stop shopping — doubler mode stayed on after a click");
    return false;
  }
  log(
    "info",
    "doubler mode off — it was on, and a click would place a doubler"
  );
  return true;
};

/**
 * One visit to the shop: UPGRADE tab, doubler mode off, the Research gate
 * from the banners, then purchases (the list, or Auto's picks re-planned
 * after each), each confirmed on screen; back to the SUSHI tab.
 */
export const shopVisit = async (run: ShopRun): Promise<ShopResult> => {
  const { game, token, log, station, overlay } = run;
  let purchases = 0;
  let refused = 0;
  let spent = 0;
  /** What the count is lowered by after refused clicks it could pay for. */
  let shortfall = 0;
  const bought: { id: number; level: number }[] = [];
  let gateRead: GateRead | null = null;
  let backOnSushi = false;
  const result = (): ShopResult => ({
    purchases,
    refused,
    spent,
    bought: [...bought],
    shortfall,
    gateRead,
    backOnSushi,
  });
  const done = async (): Promise<ShopResult> => {
    backOnSushi = await returnToSushi(game, token, run.pause);
    if (!backOnSushi) {
      log("error", "the SUSHI tab did not come back after shopping");
    }
    return result();
  };

  if (!(await switchTab(game, "upgrade"))) {
    // It may still open later than switchTab waits: done() goes back to the
    // SUSHI tab whichever shows (#314).
    log("error", "stop shopping — the UPGRADE tab did not open");
    return done();
  }
  const view = createShopView(game, token, log);
  if (!(await turnDoublerOff(game, run.doubler, log))) {
    return done();
  }

  const saveGate = researchGateFromSave(station);
  const saveFirstLocked = expectedFirstLocked(saveGate.level);
  const read = await readFirstLocked(game, view, saveFirstLocked);
  if (read === "lost") {
    return done();
  }
  // No banner anywhere opens only what the Save opens (#276): an absence is
  // weaker evidence than a banner seen, and a missed one let a locked row in.
  const unseen = read === SHOP_ROWS && saveFirstLocked < SHOP_ROWS;
  const firstLocked = unseen ? null : read;
  gateRead = firstLocked === null ? null : { firstLocked };
  const gate =
    firstLocked === null ? saveGate : researchGateFromBanner(firstLocked);
  if (unseen) {
    log(
      "warn",
      `Research gate from the Save (${saveGate.level}) — no RESEARCH banner on the last page, and the Save keeps rows from ${saveFirstLocked} locked`
    );
  } else if (firstLocked === null) {
    log(
      "warn",
      `Research gate from the Save (${saveGate.level}) — the shop's banners did not settle`
    );
  } else if (firstLocked < SHOP_ROWS) {
    log(
      "info",
      `Research gate — rows from ${firstLocked} (${upgradeName(idAt(firstLocked))}) show a RESEARCH LV ${upgLvReq(firstLocked)} banner`
    );
  }

  const shopNow = (spent: number): Shop => shopAt(run, gate, spent + shortfall);

  const exclude = new Set<number>();
  let clicks = 0;
  const queue = [...(run.list ?? [])];

  /**
   * One click on one row, made only with the row's page verified on screen:
   * bought when its `Lv` changed, refused when not, lost when the list would
   * not show the row (no click).
   */
  const buy = async (
    shop: Shop,
    b: { position: number; id: number; cost: number }
  ): Promise<"bought" | "refused" | "lost"> => {
    const top = topRowFor(b.position);
    if (!(await view.scrollTo(top))) {
      return "lost";
    }
    const row = b.position - top;
    const before = await game.readSlots(lvRequest(row));
    await game.click(upgradeButton(row));
    const after: SlotsRead = await game.readSlots({
      ...lvRequest(row),
      until: {
        previous: before.slots,
        watch: [0],
        timeoutMs: PURCHASE_CONFIRM_MS,
        compare: "pixels",
      },
    });
    const level = (shop.levels[b.id] ?? 0) + 1;
    if (!after.timedOut) {
      overlay.record(b.id, level, run.now());
      spent += b.cost;
      purchases++;
      bought.push({ id: b.id, level });
      log(
        "info",
        `bought ${upgradeName(b.id)} Lv ${level} — row ${b.position}'s Lv changed on screen; ${amount(b.cost)} bucks by the Save's prices`
      );
      return "bought";
    }
    exclude.add(b.position);
    refused++;
    const banner = bannerRows(await game.look(RESEARCH_BANNER)).includes(row);
    const state = rowState(shop, b.position);
    const unexplained =
      !banner &&
      state.kind !== "maxed" &&
      state.kind !== "owned" &&
      shop.bucks >= b.cost;
    if (unexplained) {
      // The count said it could pay: the bucks on screen are below the cost.
      shortfall += shop.bucks - b.cost * BELOW_COST;
    }
    const reason = banner
      ? "the row shows a RESEARCH banner"
      : state.kind === "maxed" || state.kind === "owned"
        ? "the row is maxed"
        : !unexplained
          ? `bucks below cost (${amount(Math.max(0, shop.bucks))} of ${amount(b.cost)} by the Save)`
          : `no banner or max seen, so the bucks are below its cost: Auto counts ${amount(b.cost * BELOW_COST)} until a newer Save (the Save trails the game)`;
    log(
      "warn",
      `re-plan — ${upgradeName(b.id)} Lv ${level}: one click on row ${b.position}'s UPGRADE changed nothing in ${PURCHASE_CONFIRM_MS} ms; ${reason}; not clicked again this visit`
    );
    return "refused";
  };

  const started = run.now();
  let timeUp = false;
  let lost = false;
  while (clicks < MAX_SHOP_CLICKS && !lost) {
    token.throwIfCancelled();
    if (run.now() - started >= SHOP_VISIT_MS) {
      timeUp = true;
      break;
    }
    const shop = shopNow(spent);
    let pick: UpgradePick;
    if (run.list !== undefined) {
      const entry = queue.shift();
      if (entry === undefined) {
        break;
      }
      const skip = listSkip(shop, entry, exclude, run.reserveHours);
      if (typeof skip === "string") {
        log("info", `skip ${skip}`);
        continue;
      }
      pick = skip;
    } else {
      const d = autoDecision(run, shop, exclude);
      if (d.kind !== "buy") {
        log("info", `shop — ${d.reason}`);
        break;
      }
      log("info", `buy — ${d.reason}`);
      pick = d.pick;
    }
    // A refused row ends the pick; the next pass plans again without it.
    let now = shop;
    for (const b of pick.buys) {
      const outcome = await buy(now, b);
      if (outcome === "lost") {
        lost = true;
        break;
      }
      clicks++;
      if (outcome === "refused") {
        break;
      }
      now = applyPick(now, { ...pick, buys: [b], cost: b.cost });
    }
  }
  if (timeUp) {
    log(
      "info",
      `stop shopping — the visit's ${SHOP_VISIT_MS / 60_000} min are up; the rest waits for the next visit`
    );
  } else if (clicks >= MAX_SHOP_CLICKS) {
    log("warn", `stop shopping — ${MAX_SHOP_CLICKS} clicks this visit`);
  }
  return done();
};

/** Why a buy-list entry is skipped, or the pick to buy. */
const listSkip = (
  shop: Shop,
  entry: SushiUpgradeBuy,
  exclude: ReadonlySet<number>,
  reserveHours: number
): string | UpgradePick => {
  const { position, id } = entry;
  const name = upgradeName(id);
  if (idAt(position) !== id) {
    return `${name} — row ${position} holds ${upgradeName(idAt(position))} now; the list is stale`;
  }
  if (exclude.has(position)) {
    return `${name} — row ${position} did not take a click this visit`;
  }
  const state = rowState(shop, position);
  if (state.kind === "locked") {
    return `${name} — row ${position} needs Research ${state.research}`;
  }
  if (state.kind !== "open") {
    return `${name} — maxed`;
  }
  if (position > 0 && !upgradeOwned(shop.levels, idAt(position - 1))) {
    return `${name} — the row above, ${upgradeName(idAt(position - 1))}, has no level yet`;
  }
  // Price and reserve by the Save; the screen has the last word on bucks.
  const one = candidateFor(shop, position);
  if (one === null) {
    return `${name} — not open`;
  }
  const reserve = reserveOf(shop, reserveHours);
  if (reserve > 0 && one.cost > shop.bucks - reserve) {
    return `${name} — ${amount(one.cost)} bucks would go below the ${amount(reserve)} reserve`;
  }
  return one;
};
