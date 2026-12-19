// PROTOTYPE (#224), throwaway. A read-only LevelDB reader: log files and
// SSTables (with Snappy), enough to pull one localStorage value out of a
// Chromium/Electron profile. It never opens a file for writing and never
// takes the LOCK.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type Entry = {
  key: Buffer;
  value: Buffer | null; // null = deletion
  seq: bigint;
  file: string;
};

export type ReadStats = {
  files: { name: string; bytes: number; entries: number; error?: string }[];
  badLogRecords: number;
  truncatedLogTail: boolean;
};

// ── CRC32C (masked) ─────────────────────────────────────────────────────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0x82f63b78 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();
const crc32c = (b: Uint8Array): number => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const unmask = (m: number): number => {
  const r = (m - 0xa282ead8) >>> 0;
  return ((r >>> 17) | (r << 15)) >>> 0;
};

// ── varints ─────────────────────────────────────────────────────────────────
const varint = (b: Buffer, p: number): [number, number] => {
  let r = 0;
  let s = 0;
  for (;;) {
    const c = b[p++]!;
    r += (c & 0x7f) * 2 ** s;
    if (c < 0x80) return [r, p];
    s += 7;
  }
};

// ── Snappy ──────────────────────────────────────────────────────────────────
export const snappy = (src: Buffer): Buffer => {
  let [len, p] = varint(src, 0);
  const out = Buffer.alloc(len);
  let o = 0;
  while (p < src.length) {
    const tag = src[p++]!;
    const kind = tag & 3;
    if (kind === 0) {
      let l = tag >>> 2;
      if (l >= 60) {
        const n = l - 59;
        l = 0;
        for (let i = 0; i < n; i++) l |= src[p++]! << (8 * i);
      }
      l += 1;
      src.copy(out, o, p, p + l);
      p += l;
      o += l;
      continue;
    }
    let l: number;
    let off: number;
    if (kind === 1) {
      l = ((tag >>> 2) & 7) + 4;
      off = ((tag >>> 5) << 8) | src[p++]!;
    } else if (kind === 2) {
      l = (tag >>> 2) + 1;
      off = src.readUInt16LE(p);
      p += 2;
    } else {
      l = (tag >>> 2) + 1;
      off = src.readUInt32LE(p);
      p += 4;
    }
    for (let i = 0; i < l; i++) out[o + i] = out[o - off + i]!;
    o += l;
  }
  if (o !== len) throw new Error(`snappy: wrote ${o} of ${len}`);
  return out;
};

// ── Write batches (log records) ─────────────────────────────────────────────
const parseBatch = (b: Buffer, file: string, out: Entry[]): number => {
  let seq = b.readBigUInt64LE(0);
  const count = b.readUInt32LE(8);
  let p = 12;
  for (let i = 0; i < count; i++) {
    const tag = b[p++]!;
    let kl: number;
    [kl, p] = varint(b, p);
    const key = b.subarray(p, p + kl);
    p += kl;
    let value: Buffer | null = null;
    if (tag === 1) {
      let vl: number;
      [vl, p] = varint(b, p);
      value = b.subarray(p, p + vl);
      p += vl;
    }
    out.push({ key, value, seq, file });
    seq++;
  }
  return count;
};

const BLOCK = 32768;
const readLog = (buf: Buffer, file: string, out: Entry[], stats: ReadStats): number => {
  let n = 0;
  let pending: Buffer[] = [];
  let p = 0;
  while (p + 7 <= buf.length) {
    const left = BLOCK - (p % BLOCK);
    if (left < 7) {
      p += left;
      continue;
    }
    const crc = buf.readUInt32LE(p);
    const len = buf.readUInt16LE(p + 4);
    const type = buf[p + 6]!;
    if (type === 0 && len === 0) {
      p += left; // zero padding (preallocated)
      continue;
    }
    if (p + 7 + len > buf.length) {
      stats.truncatedLogTail = true; // a write in progress: its tail is not on disk yet
      break;
    }
    const data = buf.subarray(p + 7, p + 7 + len);
    const ok = unmask(crc) === crc32c(Buffer.concat([buf.subarray(p + 6, p + 7), data]));
    p += 7 + len;
    if (!ok) {
      stats.badLogRecords++;
      pending = [];
      continue;
    }
    if (type === 1) n += parseBatch(Buffer.from(data), file, out);
    else if (type === 2) pending = [data];
    else if (type === 3) pending.push(data);
    else if (type === 4) {
      pending.push(data);
      n += parseBatch(Buffer.concat(pending), file, out);
      pending = [];
    }
  }
  if (pending.length) stats.truncatedLogTail = true;
  return n;
};

// ── SSTables ────────────────────────────────────────────────────────────────
const readBlock = (buf: Buffer, off: number, size: number): Buffer => {
  const raw = buf.subarray(off, off + size);
  const type = buf[off + size]!;
  if (type === 0) return raw;
  if (type === 1) return snappy(raw);
  throw new Error(`block compression ${type}`);
};
const blockEntries = (b: Buffer): [Buffer, Buffer][] => {
  const nRestarts = b.readUInt32LE(b.length - 4);
  const end = b.length - 4 - 4 * nRestarts;
  const out: [Buffer, Buffer][] = [];
  let p = 0;
  let last = Buffer.alloc(0);
  while (p < end) {
    let shared: number, ns: number, vl: number;
    [shared, p] = varint(b, p);
    [ns, p] = varint(b, p);
    [vl, p] = varint(b, p);
    const key = Buffer.concat([last.subarray(0, shared), b.subarray(p, p + ns)]);
    p += ns;
    out.push([key, b.subarray(p, p + vl)]);
    p += vl;
    last = key;
  }
  return out;
};
const readTable = (buf: Buffer, file: string, out: Entry[]): number => {
  const f = buf.subarray(buf.length - 48);
  let p = 0;
  let a: number;
  [a, p] = varint(f, p); // metaindex off
  [a, p] = varint(f, p); // metaindex size
  let io: number, is: number;
  [io, p] = varint(f, p);
  [is, p] = varint(f, p);
  void a;
  let n = 0;
  for (const [, h] of blockEntries(readBlock(buf, io, is))) {
    let q = 0;
    let bo: number, bs: number;
    [bo, q] = varint(h, q);
    [bs, q] = varint(h, q);
    for (const [ik, v] of blockEntries(readBlock(buf, bo, bs))) {
      const tail = ik.readBigUInt64LE(ik.length - 8);
      const kind = Number(tail & 0xffn);
      out.push({ key: ik.subarray(0, ik.length - 8), value: kind === 1 ? v : null, seq: tail >> 8n, file });
      n++;
    }
  }
  return n;
};

/** Every entry of every .log and .ldb file in `dir`, read-only. */
export const readAll = (dir: string): { entries: Entry[]; stats: ReadStats } => {
  const entries: Entry[] = [];
  const stats: ReadStats = { files: [], badLogRecords: 0, truncatedLogTail: false };
  for (const name of readdirSync(dir).sort()) {
    if (!/\.(log|ldb|sst)$/.test(name) || name === "LOG") continue;
    let buf: Buffer;
    try {
      buf = readFileSync(join(dir, name));
    } catch (e) {
      stats.files.push({ name, bytes: 0, entries: 0, error: String(e) });
      continue;
    }
    try {
      const n = name.endsWith(".log") ? readLog(buf, name, entries, stats) : readTable(buf, name, entries);
      stats.files.push({ name, bytes: buf.length, entries: n });
    } catch (e) {
      stats.files.push({ name, bytes: buf.length, entries: 0, error: String(e) });
    }
  }
  return { entries, stats };
};

/** The newest live version of every key whose text ends with `suffix`. */
export const latest = (entries: Entry[], suffix: string): Entry[] => {
  const best = new Map<string, Entry>();
  for (const e of entries) {
    const k = e.key.toString("latin1");
    if (!k.endsWith(suffix)) continue;
    const cur = best.get(k);
    if (!cur || e.seq > cur.seq) best.set(k, e);
  }
  return [...best.values()];
};

/** Every version of a key, oldest first (to see how many copies are on disk). */
export const versions = (entries: Entry[], suffix: string): Entry[] =>
  entries.filter((e) => e.key.toString("latin1").endsWith(suffix)).sort((a, b) => (a.seq < b.seq ? -1 : 1));

/** Chromium localStorage value: 0x00 + UTF-16LE, or 0x01 + Latin-1. */
export const localStorageString = (v: Buffer): string =>
  v[0] === 1 ? v.subarray(1).toString("latin1") : v.subarray(1).toString("utf16le");
