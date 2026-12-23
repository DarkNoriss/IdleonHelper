import type {
  CompanionRawData,
  IdleonRawData,
  RawJson,
} from "@/types/raw-json";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const parsed = (value: unknown): unknown => {
  if (typeof value !== "string") {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

/** A Save value that is an array or the JSON string of one; else null. */
export const readArray = (value: unknown): unknown[] | null => {
  const array = parsed(value);
  return Array.isArray(array) ? array : null;
};

/** A Save value that is an object or the JSON string of one; else null. */
export const readRecord = (value: unknown): Record<string, unknown> | null => {
  const record = parsed(value);
  return isRecord(record) ? record : null;
};

/** A finite number, or null when the value is missing or not a number. */
export const readNumber = (value: unknown): number | null => {
  if (typeof value !== "number" && typeof value !== "string") {
    return null;
  }
  const number = value === "" ? Number.NaN : Number(value);
  return Number.isFinite(number) ? number : null;
};

/** The two Save documents of an envelope, or of a bare `data` document. */
export const openSave = (
  save: unknown
): { root: IdleonRawData; companion: CompanionRawData | null } | null => {
  if (!isRecord(save)) {
    return null;
  }
  const { data, companion } = save as Partial<RawJson>;
  return {
    root: isRecord(data) ? (data as IdleonRawData) : (save as IdleonRawData),
    companion: isRecord(companion) ? (companion as CompanionRawData) : null,
  };
};
