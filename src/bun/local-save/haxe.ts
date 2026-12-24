// What the game's Local save is written in: Haxe's `Serializer` text, as
// openfl's SharedObject stores it. Read only as far as the reader needs plain
// values, so both kinds of map (string and int keys) become a `Map`.
// An error says where, never what: the text holds the player's names.

export class HaxeTextError extends Error {
  constructor(why: string, at: number) {
    super(`${why} at character ${at}`);
    this.name = "HaxeTextError";
  }
}

/** The value of one serialized text; throws a `HaxeTextError` on anything it does not know. */
export const unserializeHaxe = (text: string): unknown => {
  let at = 0;
  /** What `r<i>` points back to: every array, object, map, list and date, in order. */
  const values: unknown[] = [];
  /** What `R<i>` points back to: every string, in order. */
  const strings: string[] = [];

  const number = (pattern: RegExp): number => {
    pattern.lastIndex = at;
    const found = pattern.exec(text);
    if (found === null) {
      throw new HaxeTextError("no number", at);
    }
    at = pattern.lastIndex;
    return Number(found[0]);
  };
  const INT = /-?\d+/y;
  const FLOAT = /[-+0-9.eE]+/y;

  const earlier = <T>(list: readonly T[]): T => {
    const start = at;
    const index = number(INT);
    if (index < 0 || index >= list.length) {
      throw new HaxeTextError("a reference to nothing", start);
    }
    return list[index]!;
  };

  const expect = (char: string): void => {
    if (text[at] !== char) {
      throw new HaxeTextError(`no "${char}"`, at);
    }
    at++;
  };

  const key = (): string => {
    const start = at;
    const read = value();
    if (typeof read !== "string") {
      throw new HaxeTextError("a key that is no string", start);
    }
    return read;
  };

  const value = (): unknown => {
    const start = at;
    switch (text[at++]) {
      case "n":
        return null;
      case "t":
        return true;
      case "f":
        return false;
      case "z":
        return 0;
      case "i":
        return number(INT);
      case "d":
        return number(FLOAT);
      case "k":
        return Number.NaN;
      case "m":
        return Number.NEGATIVE_INFINITY;
      case "p":
        return Number.POSITIVE_INFINITY;
      case "y": {
        const length = number(INT);
        expect(":");
        if (length < 0 || at + length > text.length) {
          throw new HaxeTextError("a string past the end", start);
        }
        const raw = text.slice(at, at + length);
        at += length;
        let read = raw;
        try {
          read = decodeURIComponent(raw);
        } catch {
          // Not URL-encoded after all: taken as it stands.
        }
        strings.push(read);
        return read;
      }
      case "R":
        return earlier(strings);
      case "r":
        return earlier(values);
      case "a":
      case "l": {
        const list: unknown[] = [];
        values.push(list);
        while (text[at] !== "h") {
          if (text[at] === "u") {
            at++;
            const nulls = number(INT);
            if (nulls < 0 || nulls > text.length) {
              throw new HaxeTextError("a run of nulls too long", start);
            }
            for (let i = 0; i < nulls; i++) {
              list.push(null);
            }
          } else {
            list.push(value());
          }
        }
        at++;
        return list;
      }
      case "o": {
        const object = Object.create(null) as Record<string, unknown>;
        values.push(object);
        while (text[at] !== "g") {
          const name = key();
          object[name] = value();
        }
        at++;
        return object;
      }
      case "b": {
        const map = new Map<string, unknown>();
        values.push(map);
        while (text[at] !== "h") {
          const name = key();
          map.set(name, value());
        }
        at++;
        return map;
      }
      case "q": {
        const map = new Map<number, unknown>();
        values.push(map);
        while (text[at] === ":") {
          at++;
          const name = number(INT);
          map.set(name, value());
        }
        expect("h");
        return map;
      }
      case "v": {
        const date = /\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/y;
        date.lastIndex = at;
        const written = date.exec(text);
        const read =
          written === null
            ? new Date(number(FLOAT))
            : new Date(written[0].replace(" ", "T"));
        if (written !== null) {
          at = date.lastIndex;
        }
        values.push(read);
        return read;
      }
      default:
        throw new HaxeTextError("an unknown kind of value", start);
    }
  };

  return value();
};
