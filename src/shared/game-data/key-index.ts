/**
 * The key index of `docs/game-data/README.md`: every top-level Save key per
 * Save document, with how much of it a Game-data doc maps. Written by hand;
 * read here so the Sample Save trimmer and the index test share one parser.
 */

export const SAVE_DOCUMENTS = ["data", "companion"] as const;
export type SaveDocument = (typeof SAVE_DOCUMENTS)[number];

export const KEY_STATUSES = ["mapped", "partly", "unknown"] as const;
export type KeyStatus = (typeof KEY_STATUSES)[number];

export type KeyIndexRow = {
  key: string;
  status: KeyStatus;
  /** The Game-data doc's path relative to `docs/game-data/`, anchor dropped. */
  doc: string | null;
};

export type KeyIndex = Record<SaveDocument, KeyIndexRow[]>;

const DOCUMENT_HEADING = /^###\s+`?(\w+)`?\s*$/;
const LINK = /\[[^\]]*\]\(([^)#\s]+)(?:#[^)]*)?\)/;

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());

const unquote = (cell: string): string => cell.replace(/^`(.*)`$/, "$1");

const isKeyStatus = (s: string): s is KeyStatus =>
  (KEY_STATUSES as readonly string[]).includes(s);

const isSaveDocument = (s: string): s is SaveDocument =>
  (SAVE_DOCUMENTS as readonly string[]).includes(s);

/**
 * Reads the `| Key | Status | Doc |` tables under the `### \`data\`` and
 * `### \`companion\`` headings. Throws on an unknown status or a key listed
 * twice in one document.
 */
export const parseKeyIndex = (markdown: string): KeyIndex => {
  const index: KeyIndex = { data: [], companion: [] };
  let current: SaveDocument | null = null;

  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith("#")) {
      const heading = DOCUMENT_HEADING.exec(line);
      current = heading && isSaveDocument(heading[1]!) ? heading[1] : null;
      continue;
    }
    if (current === null || !line.trim().startsWith("|")) {
      continue;
    }
    const [keyCell = "", statusCell = "", docCell = ""] = cells(line);
    if (keyCell === "Key" || /^:?-+:?$/.test(keyCell)) {
      continue;
    }
    const key = unquote(keyCell);
    if (!isKeyStatus(statusCell)) {
      throw new Error(
        `key index: ${current}.${key} has status "${statusCell}", expected one of ${KEY_STATUSES.join(" / ")}`
      );
    }
    if (index[current].some((row) => row.key === key)) {
      throw new Error(`key index: ${current}.${key} is listed twice`);
    }
    index[current].push({
      key,
      status: statusCell,
      doc: LINK.exec(docCell)?.[1] ?? null,
    });
  }
  return index;
};

const emptyLike = (value: unknown): unknown => {
  if (Array.isArray(value)) return [];
  if (value === null) return null;
  switch (typeof value) {
    case "string":
      return "";
    case "number":
      return 0;
    case "boolean":
      return false;
    case "object":
      return {};
    default:
      return null;
  }
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const trimDocument = (
  doc: Record<string, unknown>,
  rows: KeyIndexRow[]
): Record<string, unknown> => {
  const keep = new Set(
    rows.filter((r) => r.status !== "unknown").map((r) => r.key)
  );
  return Object.fromEntries(
    Object.entries(doc).map(([key, value]) => [
      key,
      keep.has(key) ? value : emptyLike(value),
    ])
  );
};

/** A raw Save envelope from its file: as it is, or in the view's persisted
 *  `raw-json-storage` value that wraps it. */
export const parseRawSave = (text: string): Record<string, unknown> => {
  const raw = JSON.parse(text) as Record<string, unknown>;
  const persisted = (raw.state as { rawJson?: unknown } | undefined)?.rawJson;
  return typeof persisted === "string"
    ? (JSON.parse(persisted) as Record<string, unknown>)
    : raw;
};

/**
 * Trims a raw Save envelope into a Sample Save by allow-list: every key name
 * of `data` and `companion` stays; only keys the index marks mapped or partly
 * keep their value, every other value becomes an empty value of the same JSON
 * type. Envelope fields other than `data` and `companion` become null.
 */
export const trimSave = (
  raw: Record<string, unknown>,
  index: KeyIndex
): Record<string, unknown> => {
  if (!isRecord(raw.data)) {
    throw new Error("trimSave: the raw Save has no data document");
  }
  const out: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(raw)) {
    if (isSaveDocument(field)) {
      out[field] = isRecord(value) ? trimDocument(value, index[field]) : null;
    } else {
      out[field] = null;
    }
  }
  return out;
};
