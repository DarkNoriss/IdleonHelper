import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { OptimizerGroupMode } from "@/parsers/optimizer-core";
import {
  ALCHEMY_DEFAULTS,
  type AlchemySettings,
  settingsOf as alchemySettingsOf,
} from "@/shared/alchemy/settings";
import {
  CONSTRUCTION_DEFAULTS,
  settingsOf,
  type ConstructionSettings,
} from "@/shared/construction/settings";
import {
  ALL_JOBS as MINEHEAD_JOBS,
  type MineheadSwitches,
} from "@/shared/minehead/due";
import { ALL_JOBS, type ResearchSwitches } from "@/shared/research/due";
import { COOK_RATE_BUDGET } from "@/shared/sushi/optimizer";
import type { CompassCategory, CompassRphRates } from "@/types/compass";
import type { GrimoireCategory, GrimoireRphRates } from "@/types/grimoire";
import type { SushiSettings } from "@/types/scripts";
import type { TesseractCategory, TesseractRphRates } from "@/types/tesseract";

type CandyPrefs = { duration: string };
type BossFarmerPrefs = { iterations: string };
type W6EmperorPrefs = { presetSlot: number | null; skipReset: boolean };
type CardsPrefs = { slot: string };
/** What an older version kept of its Bubble picker, which the Bubble goals
 *  replaced (#700). */
type OldBubblePicks = { selections?: Record<string, unknown> };
type TrappingPlacePrefs = { critter: string; trap: string; timer: string };
type TrappingCollectPrefs = { trap: string; timer: string };
type TrappingPrefs = {
  place: TrappingPlacePrefs;
  collect: TrappingCollectPrefs;
};
type FarmingPrefs = { overgrowth: string };
/** Auto's settings, owned by the Sushi Station Advisor (#240). */
type SushiAutoPrefs = Required<SushiSettings>;

/**
 * Auto's settings as a new player gets them: every switch on, Priority Auto,
 * no reserve, and the limited mode off (#267: no Cook rate budget; 120 Cooks
 * an hour when it is turned on).
 */
export const SUSHI_AUTO_DEFAULTS: SushiAutoPrefs = {
  letScriptPickCookTier: true,
  priority: "auto",
  letAutoBuyUpgrades: true,
  reserveHours: 0,
  letAutoSetFires: true,
  letAutoUseShakers: true,
  limitGameWindow: false,
  cookRateBudget: COOK_RATE_BUDGET,
};
type CompassOptimizerPrefs = {
  category: CompassCategory;
  rph: CompassRphRates;
  // Sorted resource indices the user has UNCHECKED (excluded). Empty = "all".
  disabledDusts: number[];
  maxSteps: number;
  customMaxSteps: number;
  groupMode: OptimizerGroupMode;
  onlyAffordable: boolean;
};
type TesseractOptimizerPrefs = {
  category: TesseractCategory;
  rph: TesseractRphRates;
  // Sorted resource indices the user has UNCHECKED (excluded). Empty = "all".
  disabledTachyons: number[];
  maxSteps: number;
  customMaxSteps: number;
  groupMode: OptimizerGroupMode;
  onlyAffordable: boolean;
};
type GrimoireOptimizerPrefs = {
  category: GrimoireCategory;
  rph: GrimoireRphRates;
  // Sorted resource indices the user has UNCHECKED (excluded). Empty = "all".
  disabledBones: number[];
  maxSteps: number;
  customMaxSteps: number;
  groupMode: OptimizerGroupMode;
  onlyAffordable: boolean;
};
// Timestamp of the last upgrader run; used by the tab to gate the run
// button until a fresh cloudsave (`lastUpdated > lastRunAt`) has landed.
type UpgraderRunState = { lastRunAt: number | null };

type UiPrefsState = {
  candy: CandyPrefs;
  bossFarmer: BossFarmerPrefs;
  w6Emperor: W6EmperorPrefs;
  cards: CardsPrefs;
  /** Only there until the player has read that it is gone. */
  alchemy?: OldBubblePicks;
  /** The Alchemy page's settings (#645). */
  alchemyAuto: AlchemySettings;
  trapping: TrappingPrefs;
  farming: FarmingPrefs;
  sushiAuto: SushiAutoPrefs;
  /** The Construction Script's settings (#518). */
  constructionAuto: ConstructionSettings;
  /** Which jobs Research Auto does (#420). */
  researchAuto: ResearchSwitches;
  /** Which jobs Minehead Auto does (#572). */
  mineheadAuto: MineheadSwitches;
  sushiUpgraderRun: UpgraderRunState;
  compassOptimizer: CompassOptimizerPrefs;
  compassUpgraderRun: UpgraderRunState;
  tesseractOptimizer: TesseractOptimizerPrefs;
  tesseractUpgraderRun: UpgraderRunState;
  grimoireOptimizer: GrimoireOptimizerPrefs;
  grimoireUpgraderRun: UpgraderRunState;

  setCandy: (patch: Partial<CandyPrefs>) => void;
  setBossFarmer: (patch: Partial<BossFarmerPrefs>) => void;
  setW6Emperor: (patch: Partial<W6EmperorPrefs>) => void;
  setCards: (patch: Partial<CardsPrefs>) => void;
  forgetOldBubblePicks: () => void;
  setAlchemyAuto: (patch: Partial<AlchemySettings>) => void;
  setTrappingPlace: (patch: Partial<TrappingPlacePrefs>) => void;
  setTrappingCollect: (patch: Partial<TrappingCollectPrefs>) => void;
  setFarming: (patch: Partial<FarmingPrefs>) => void;
  setSushiAuto: (patch: Partial<SushiAutoPrefs>) => void;
  setConstructionAuto: (patch: Partial<ConstructionSettings>) => void;
  setResearchAuto: (patch: Partial<ResearchSwitches>) => void;
  setMineheadAuto: (patch: Partial<MineheadSwitches>) => void;
  setSushiUpgraderRun: (patch: Partial<UpgraderRunState>) => void;
  setCompassOptimizer: (patch: Partial<CompassOptimizerPrefs>) => void;
  setCompassUpgraderRun: (patch: Partial<UpgraderRunState>) => void;
  setTesseractOptimizer: (patch: Partial<TesseractOptimizerPrefs>) => void;
  setTesseractUpgraderRun: (patch: Partial<UpgraderRunState>) => void;
  setGrimoireOptimizer: (patch: Partial<GrimoireOptimizerPrefs>) => void;
  setGrimoireUpgraderRun: (patch: Partial<UpgraderRunState>) => void;
};

/** Whether an older version kept Bubbles that the player had picked. */
export const hasOldBubblePicks = (kept: OldBubblePicks | undefined): boolean =>
  Object.values(kept?.selections ?? {}).some(
    (picked) =>
      (Array.isArray(picked) || typeof picked === "string") && picked.length > 0
  );

export const useUiPrefsStore = create<UiPrefsState>()(
  persist(
    (set) => ({
      candy: { duration: "1h" },
      bossFarmer: { iterations: "150" },
      w6Emperor: { presetSlot: 4, skipReset: false },
      cards: { slot: "1" },
      alchemyAuto: ALCHEMY_DEFAULTS,
      trapping: {
        place: { critter: "", trap: "", timer: "" },
        collect: { trap: "", timer: "" },
      },
      farming: { overgrowth: "0" },
      sushiAuto: SUSHI_AUTO_DEFAULTS,
      constructionAuto: CONSTRUCTION_DEFAULTS,
      researchAuto: ALL_JOBS,
      mineheadAuto: MINEHEAD_JOBS,
      sushiUpgraderRun: { lastRunAt: null },
      compassOptimizer: {
        category: "all",
        rph: { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1 },
        disabledDusts: [],
        maxSteps: 25,
        customMaxSteps: 25,
        groupMode: "none",
        onlyAffordable: false,
      },
      compassUpgraderRun: { lastRunAt: null },
      tesseractOptimizer: {
        category: "all",
        rph: { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 },
        disabledTachyons: [],
        maxSteps: 25,
        customMaxSteps: 25,
        groupMode: "none",
        onlyAffordable: false,
      },
      tesseractUpgraderRun: { lastRunAt: null },
      grimoireOptimizer: {
        category: "all",
        rph: { 0: 1, 1: 1, 2: 1, 3: 1 },
        disabledBones: [],
        maxSteps: 25,
        customMaxSteps: 25,
        groupMode: "none",
        onlyAffordable: false,
      },
      grimoireUpgraderRun: { lastRunAt: null },

      setCandy: (patch) => set((s) => ({ candy: { ...s.candy, ...patch } })),
      setBossFarmer: (patch) =>
        set((s) => ({ bossFarmer: { ...s.bossFarmer, ...patch } })),
      setW6Emperor: (patch) =>
        set((s) => ({ w6Emperor: { ...s.w6Emperor, ...patch } })),
      setCards: (patch) => set((s) => ({ cards: { ...s.cards, ...patch } })),
      forgetOldBubblePicks: () => set({ alchemy: undefined }),
      setAlchemyAuto: (patch) =>
        set((s) => ({
          alchemyAuto: { ...alchemySettingsOf(s.alchemyAuto), ...patch },
        })),
      setTrappingPlace: (patch) =>
        set((s) => ({
          trapping: {
            ...s.trapping,
            place: { ...s.trapping.place, ...patch },
          },
        })),
      setTrappingCollect: (patch) =>
        set((s) => ({
          trapping: {
            ...s.trapping,
            collect: { ...s.trapping.collect, ...patch },
          },
        })),
      setFarming: (patch) =>
        set((s) => ({ farming: { ...s.farming, ...patch } })),
      setSushiAuto: (patch) =>
        set((s) => ({
          sushiAuto: { ...SUSHI_AUTO_DEFAULTS, ...s.sushiAuto, ...patch },
        })),
      setConstructionAuto: (patch) =>
        set((s) => ({
          constructionAuto: {
            ...settingsOf(s.constructionAuto),
            ...patch,
          },
        })),
      setResearchAuto: (patch) =>
        set((s) => ({
          researchAuto: { ...ALL_JOBS, ...s.researchAuto, ...patch },
        })),
      setMineheadAuto: (patch) =>
        set((s) => ({
          mineheadAuto: { ...MINEHEAD_JOBS, ...s.mineheadAuto, ...patch },
        })),
      setSushiUpgraderRun: (patch) =>
        set((s) => ({
          sushiUpgraderRun: { ...s.sushiUpgraderRun, ...patch },
        })),
      setCompassOptimizer: (patch) =>
        set((s) => ({
          compassOptimizer: { ...s.compassOptimizer, ...patch },
        })),
      setCompassUpgraderRun: (patch) =>
        set((s) => ({
          compassUpgraderRun: { ...s.compassUpgraderRun, ...patch },
        })),
      setTesseractOptimizer: (patch) =>
        set((s) => ({
          tesseractOptimizer: { ...s.tesseractOptimizer, ...patch },
        })),
      setTesseractUpgraderRun: (patch) =>
        set((s) => ({
          tesseractUpgraderRun: { ...s.tesseractUpgraderRun, ...patch },
        })),
      setGrimoireOptimizer: (patch) =>
        set((s) => ({
          grimoireOptimizer: { ...s.grimoireOptimizer, ...patch },
        })),
      setGrimoireUpgraderRun: (patch) =>
        set((s) => ({
          grimoireUpgraderRun: { ...s.grimoireUpgraderRun, ...patch },
        })),
    }),
    {
      name: "ui-prefs-storage",
    }
  )
);
