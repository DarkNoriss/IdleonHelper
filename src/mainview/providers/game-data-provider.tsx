import { createContext, type ReactNode, useContext, useMemo } from "react";
import { parseAlchemy } from "@/parsers/alchemy";
import { type BossFarmerData, parseBossFarmer } from "@/parsers/boss-farmer";
import { parseCompass } from "@/parsers/compass";
import { parseConstruction } from "@/parsers/construction";
import { parseDaily } from "@/parsers/daily";
import { type EmperorData, parseEmperor } from "@/parsers/emperor";
import { parseGrimoire } from "@/parsers/grimoire";
import { type MissingSalt, parseMissingSalts } from "@/parsers/missing-salts";
import { parseSushiStation } from "@/parsers/sushi-station";
import { parseTesseract } from "@/parsers/tesseract";
import type { Daily } from "@/shared/daily-allowance";
import { useRawJsonStore } from "@/store/raw-json.ts";
import type { AlchemyData } from "@/types/alchemy";
import type { CompassData } from "@/types/compass";
import type { ParsedConstructionData } from "@/types/construction";
import type { GrimoireData } from "@/types/grimoire";
import type { RawJson } from "@/types/raw-json";
import type { SushiStationData } from "@/types/sushi-station";
import type { TesseractData } from "@/types/tesseract";

type GameDataContextType = {
  construction: ParsedConstructionData | null;
  bossFarmer: BossFarmerData | null;
  daily: Daily | null;
  missingSalts: MissingSalt[] | null;
  emperor: EmperorData | null;
  sushiStation: SushiStationData | null;
  compass: CompassData | null;
  grimoire: GrimoireData | null;
  tesseract: TesseractData | null;
  alchemy: AlchemyData | null;
};

const EMPTY_GAME_DATA: GameDataContextType = {
  construction: null,
  bossFarmer: null,
  daily: null,
  missingSalts: null,
  emperor: null,
  sushiStation: null,
  compass: null,
  grimoire: null,
  tesseract: null,
  alchemy: null,
};

const GameDataContext = createContext<GameDataContextType>(EMPTY_GAME_DATA);

export const useGameData = () => useContext(GameDataContext);

type GameDataProviderProps = {
  children: ReactNode;
};

const parseOrNull = <T,>(
  json: RawJson,
  parse: (json: RawJson) => T,
  label: string
): T | null => {
  try {
    return parse(json);
  } catch (error) {
    console.error(`Failed to parse ${label} data:`, error);
    return null;
  }
};

const parseGameData = (json: RawJson | null): GameDataContextType => {
  if (!json) {
    return EMPTY_GAME_DATA;
  }
  return {
    construction: parseOrNull(json, parseConstruction, "construction"),
    bossFarmer: parseOrNull(json, parseBossFarmer, "boss-farmer"),
    daily: parseOrNull(json, parseDaily, "daily"),
    missingSalts: parseOrNull(json, parseMissingSalts, "missing salts"),
    emperor: parseOrNull(json, parseEmperor, "emperor"),
    sushiStation: parseOrNull(json, parseSushiStation, "sushi-station"),
    compass: parseOrNull(json, parseCompass, "compass"),
    grimoire: parseOrNull(json, parseGrimoire, "grimoire"),
    tesseract: parseOrNull(json, parseTesseract, "tesseract"),
    alchemy: parseOrNull(json, parseAlchemy, "alchemy"),
  };
};

export const GameDataProvider = ({ children }: GameDataProviderProps) => {
  const parsedJson = useRawJsonStore((state) => state.parsedJson);
  const value = useMemo(() => parseGameData(parsedJson), [parsedJson]);

  return (
    <GameDataContext.Provider value={value}>
      {children}
    </GameDataContext.Provider>
  );
};
