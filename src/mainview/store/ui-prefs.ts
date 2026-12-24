import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { OptimizerGroupMode } from "@/parsers/optimizer-core";
import {
  CONSTRUCTION_DEFAULTS,
  type ConstructionSettings,
} from "@/shared/construction/settings";
import { ALL_JOBS, type ResearchSwitches } from "@/shared/research/due";
import { COOK_RATE_BUDGET } from "@/shared/sushi/optimizer";
import type { Selections } from "@/types/alchemy";
import type { CompassCategory, CompassRphRates } from "@/types/compass";
import type { SolverFocus } from "@/types/construction";
import type { GrimoireCategory, GrimoireRphRates } from "@/types/grimoire";
import type { SushiSettings } from "@/types/scripts";
import type { TesseractCategory, TesseractRphRates } from "@/types/tesseract";

type CandyPrefs = { duration: string };
type BossFarmerPrefs = { iterations: string };
type W6EmperorPrefs = { presetSlot: number | null; skipReset: boolean };
type CardsPrefs = { slot: string };
type AlchemyPrefs = { selections: Selections; intervalMinutes: number };
type PrismaticPrefs = { showDone: boolean };
type ConstructionPrefs = { focus: SolverFocus };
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
  alchemy: AlchemyPrefs;
  prismatic: PrismaticPrefs;
  construction: ConstructionPrefs;
  trapping: TrappingPrefs;
  farming: FarmingPrefs;
  sushiAuto: SushiAutoPrefs;
  /** The Construction Script's settings (#518). */
  constructionAuto: ConstructionSettings;
  /** Which jobs Research Auto does (#420). */
  researchAuto: ResearchSwitches;
  sushiUpgraderRun: UpgraderRunState;
  compassOptimizer: CompassOptimizerPrefs;
  compassUpgraderRun: UpgraderRunState;
  tesseractOptimizer: TesseractOptimizerPrefs;
  tesseractUpgraderRun: UpgraderRunState;
  grimoireOptimizer: GrimoireOptimizerPrefs;
  grimoireUpgraderRun: UpgraderRunState;
  constructionApplyRun: UpgraderRunState;

  setCandy: (patch: Partial<CandyPrefs>) => void;
  setBossFarmer: (patch: Partial<BossFarmerPrefs>) => void;
  setW6Emperor: (patch: Partial<W6EmperorPrefs>) => void;
  setCards: (patch: Partial<CardsPrefs>) => void;
  setAlchemy: (patch: Partial<AlchemyPrefs>) => void;
  setPrismatic: (patch: Partial<PrismaticPrefs>) => void;
  setConstruction: (patch: Partial<ConstructionPrefs>) => void;
  setTrappingPlace: (patch: Partial<TrappingPlacePrefs>) => void;
  setTrappingCollect: (patch: Partial<TrappingCollectPrefs>) => void;
  setFarming: (patch: Partial<FarmingPrefs>) => void;
  setSushiAuto: (patch: Partial<SushiAutoPrefs>) => void;
  setConstructionAuto: (patch: Partial<ConstructionSettings>) => void;
  setResearchAuto: (patch: Partial<ResearchSwitches>) => void;
  setSushiUpgraderRun: (patch: Partial<UpgraderRunState>) => void;
  setCompassOptimizer: (patch: Partial<CompassOptimizerPrefs>) => void;
  setCompassUpgraderRun: (patch: Partial<UpgraderRunState>) => void;
  setTesseractOptimizer: (patch: Partial<TesseractOptimizerPrefs>) => void;
  setTesseractUpgraderRun: (patch: Partial<UpgraderRunState>) => void;
  setGrimoireOptimizer: (patch: Partial<GrimoireOptimizerPrefs>) => void;
  setGrimoireUpgraderRun: (patch: Partial<UpgraderRunState>) => void;
  setConstructionApplyRun: (patch: Partial<UpgraderRunState>) => void;
};

const INITIAL_ALCHEMY_SELECTIONS: Selections = {
  power: [],
  quicc: [],
  highIq: [],
  kazam: [],
};

export const useUiPrefsStore = create<UiPrefsState>()(
  persist(
    (set) => ({
      candy: { duration: "1h" },
      bossFarmer: { iterations: "150" },
      w6Emperor: { presetSlot: 4, skipReset: false },
      cards: { slot: "1" },
      alchemy: {
        selections: INITIAL_ALCHEMY_SELECTIONS,
        intervalMinutes: 5,
      },
      prismatic: { showDone: false },
      construction: { focus: "exp" },
      trapping: {
        place: { critter: "", trap: "", timer: "" },
        collect: { trap: "", timer: "" },
      },
      farming: { overgrowth: "0" },
      sushiAuto: SUSHI_AUTO_DEFAULTS,
      constructionAuto: CONSTRUCTION_DEFAULTS,
      researchAuto: ALL_JOBS,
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
      constructionApplyRun: { lastRunAt: null },

      setCandy: (patch) => set((s) => ({ candy: { ...s.candy, ...patch } })),
      setBossFarmer: (patch) =>
        set((s) => ({ bossFarmer: { ...s.bossFarmer, ...patch } })),
      setW6Emperor: (patch) =>
        set((s) => ({ w6Emperor: { ...s.w6Emperor, ...patch } })),
      setCards: (patch) => set((s) => ({ cards: { ...s.cards, ...patch } })),
      setAlchemy: (patch) =>
        set((s) => ({ alchemy: { ...s.alchemy, ...patch } })),
      setPrismatic: (patch) =>
        set((s) => ({ prismatic: { ...s.prismatic, ...patch } })),
      setConstruction: (patch) =>
        set((s) => ({ construction: { ...s.construction, ...patch } })),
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
            ...CONSTRUCTION_DEFAULTS,
            ...s.constructionAuto,
            ...patch,
          },
        })),
      setResearchAuto: (patch) =>
        set((s) => ({
          researchAuto: { ...ALL_JOBS, ...s.researchAuto, ...patch },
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
      setConstructionApplyRun: (patch) =>
        set((s) => ({
          constructionApplyRun: { ...s.constructionApplyRun, ...patch },
        })),
    }),
    {
      name: "ui-prefs-storage",
    }
  )
);
