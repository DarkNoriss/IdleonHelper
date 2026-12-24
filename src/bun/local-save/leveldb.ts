// Reads a LevelDB that another program (Chromium) writes: its log files and
// its tables, Snappy included. Pure: it takes the bytes of the files and never
// opens one. Every record and block carries a CRC32C, checked here.
//
// The two kinds of file differ in what damage means. The end of a log may be a
// write still under way, so a record that is cut or fails its checksum is left
// out, as LevelDB itself does, and the version before it counts. A table is
// written once: damage in it may hide the newest version, so it throws.

export class LevelDbDamageError extends Error {
  constructor(why: string) {
    super(why);
    this.name = "LevelDbDamageError";
  }
}

export type LevelDbEntry = {
  readonly key: Buffer;
  /** Null: the key was deleted. */
  readonly value: Buffer | null;
  /** Counts up with every write; the highest is the newest. */
  readonly sequence: bigint;
};

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let c = byte;
  for (let bit = 0; bit < 8; bit++) {
    c = c & 1 ? 0x82f63b78 ^ (c >>> 1) : c >>> 1;
  }
  return c >>> 0;
});

/** The checksum as LevelDB stores it: CRC32C, rotated and shifted ("masked"). */
export const maskedCrc32c = (bytes: Uint8Array): number => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  c = (c ^ 0xffffffff) >>> 0;
  return (((c >>> 15) | (c << 17)) + 0xa282ead8) >>> 0;
};

/** Reads on through `bytes`; throws rather than read past the end. */
const cursor = (bytes: Buffer) => {
  let at = 0;
  const take = (length: number): Buffer => {
    if (length > bytes.length - at) {
      throw new LevelDbDamageError("a length runs past the end");
    }
    at += length;
    return bytes.subarray(at - length, at);
  };
  const byte = (): number => take(1)[0]!;
  const varint = (): number => {
    let value = 0;
    for (let scale = 1; scale <= 2 ** 49; scale *= 128) {
      const b = byte();
      value += (b & 0x7f) * scale;
      if (b < 0x80) {
        return value;
      }
    }
    throw new LevelDbDamageError("a number is too long");
  };
  return { take, byte, varint, atEnd: () => at >= bytes.length };
};

/** Snappy's raw format, as in a table's blocks. */
export const unsnappy = (packed: Buffer): Buffer => {
  const read = cursor(packed);
  const length = read.varint();
  // Snappy packs at most about 21 times.
  if (length > packed.length * 64) {
    throw new LevelDbDamageError("a packed block claims too great a size");
  }
  const out = Buffer.alloc(length);
  let at = 0;
  const room = (n: number): void => {
    if (n > length - at) {
      throw new LevelDbDamageError("a packed block is longer than it says");
    }
  };
  while (!read.atEnd()) {
    const tag = read.byte();
    const kind = tag & 3;
    if (kind === 0) {
      let n = tag >>> 2;
      if (n >= 60) {
        n = read.take(n - 59).readUIntLE(0, n - 59);
      }
      n += 1;
      room(n);
      read.take(n).copy(out, at);
      at += n;
      continue;
    }
    const n = kind === 1 ? ((tag >>> 2) & 7) + 4 : (tag >>> 2) + 1;
    const back =
      kind === 1
        ? ((tag >>> 5) << 8) | read.byte()
        : kind === 2
          ? read.take(2).readUInt16LE(0)
          : read.take(4).readUInt32LE(0);
    room(n);
    if (back === 0 || back > at) {
      throw new LevelDbDamageError("a packed block points before its start");
    }
    // Byte by byte: the copy may overlap what it writes.
    for (let i = 0; i < n; i++, at++) {
      out[at] = out[at - back]!;
    }
  }
  if (at !== length) {
    throw new LevelDbDamageError("a packed block is shorter than it says");
  }
  return out;
};

/** One log record: a batch of writes with sequence numbers in a row. */
const batchEntries = (batch: Buffer): LevelDbEntry[] => {
  const read = cursor(batch);
  let sequence = read.take(8).readBigUInt64LE(0);
  const count = read.take(4).readUInt32LE(0);
  const entries: LevelDbEntry[] = [];
  for (let i = 0; i < count; i++) {
    const isPut = read.byte() === 1;
    const key = read.take(read.varint());
    const value = isPut ? read.take(read.varint()) : null;
    entries.push({ key, value, sequence: sequence++ });
  }
  return entries;
};

const LOG_BLOCK = 32_768;
const LOG_HEADER = 7;
const FULL = 1;
const FIRST = 2;
const MIDDLE = 3;
const LAST = 4;

/** Every whole write of a log file. */
export const logEntries = (log: Buffer): LevelDbEntry[] => {
  const entries: LevelDbEntry[] = [];
  /** The parts of a record that began and has not ended; null between records. */
  let parts: Buffer[] | null = null;
  let at = 0;
  while (at + LOG_HEADER <= log.length) {
    const left = LOG_BLOCK - (at % LOG_BLOCK);
    if (left < LOG_HEADER) {
      at += left;
      continue;
    }
    const length = log.readUInt16LE(at + 4);
    const type = log[at + 6]!;
    const end = at + LOG_HEADER + length;
    // Not on the disk yet, or a checksum that does not fit. Its length cannot
    // be trusted either, so the reading goes on at the next block. Zeros laid
    // out for later writes land here too.
    if (
      length > left - LOG_HEADER ||
      end > log.length ||
      log.readUInt32LE(at) !== maskedCrc32c(log.subarray(at + 6, end))
    ) {
      parts = null;
      at += left;
      continue;
    }
    const data = log.subarray(at + LOG_HEADER, end);
    at = end;
    if (type === FULL) {
      parts = null;
      entries.push(...batchEntries(data));
    } else if (type === FIRST) {
      parts = [data];
    } else if (type === MIDDLE) {
      parts?.push(data);
    } else if (type === LAST && parts !== null) {
      parts.push(data);
      entries.push(...batchEntries(Buffer.concat(parts)));
      parts = null;
    }
  }
  return entries;
};

const TABLE_FOOTER = 48;
const TABLE_MAGIC = 0xdb4775248b80fb57n;

/** The block a handle (offset and size) points to, checked and unpacked. */
const tableBlock = (table: Buffer, handle: Buffer): Buffer => {
  const read = cursor(handle);
  const offset = read.varint();
  const end = offset + read.varint();
  if (end + 5 > table.length) {
    throw new LevelDbDamageError("a block lies past the table's end");
  }
  if (
    table.readUInt32LE(end + 1) !==
    maskedCrc32c(table.subarray(offset, end + 1))
  ) {
    throw new LevelDbDamageError("a block's checksum does not fit");
  }
  const block = table.subarray(offset, end);
  const packing = table[end]!;
  if (packing > 1) {
    throw new LevelDbDamageError(`a block is packed in an unknown way`);
  }
  return packing === 1 ? unsnappy(block) : block;
};

/** A block's keys and values; each key is stored as what differs from the last. */
const blockPairs = (block: Buffer): [key: Buffer, value: Buffer][] => {
  const restarts = block.length < 4 ? -1 : block.readUInt32LE(block.length - 4);
  const end = block.length - 4 - 4 * restarts;
  if (restarts < 0 || end < 0) {
    throw new LevelDbDamageError("a block has no end mark");
  }
  const read = cursor(block.subarray(0, end));
  const pairs: [Buffer, Buffer][] = [];
  let last = Buffer.alloc(0);
  while (!read.atEnd()) {
    const shared = read.varint();
    const own = read.varint();
    const valueLength = read.varint();
    last = Buffer.concat([last.subarray(0, shared), read.take(own)]);
    pairs.push([last, read.take(valueLength)]);
  }
  return pairs;
};

/** Every entry of a table file (`.ldb`). */
export const tableEntries = (table: Buffer): LevelDbEntry[] => {
  if (
    table.length < TABLE_FOOTER ||
    table.readBigUInt64LE(table.length - 8) !== TABLE_MAGIC
  ) {
    throw new LevelDbDamageError("a table has no end mark");
  }
  const footer = cursor(table.subarray(table.length - TABLE_FOOTER));
  footer.varint(); // the metaindex: its offset
  footer.varint(); // and size
  const index = tableBlock(table, footer.take(20));
  const entries: LevelDbEntry[] = [];
  for (const [, handle] of blockPairs(index)) {
    for (const [internalKey, value] of blockPairs(tableBlock(table, handle))) {
      const keyLength = internalKey.length - 8;
      if (keyLength < 0) {
        throw new LevelDbDamageError("a key has no sequence number");
      }
      const tail = internalKey.readBigUInt64LE(keyLength);
      entries.push({
        key: internalKey.subarray(0, keyLength),
        value: (tail & 0xffn) === 1n ? value : null,
        sequence: tail >> 8n,
      });
    }
  }
  return entries;
};
