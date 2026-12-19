// PROTOTYPE (#224), throwaway. Haxe `Unserializer` for what the game's
// openfl SharedObject writes. StringMaps (`b`) and IntMaps (`q`) become HxMap,
// so the game's own cloud-save code can run on them (`.h`).
/** A Haxe map as the game's runtime holds it: entries under `.h`. */
export class HxMap {
  h: Record<string, unknown> = {};
}
export type Counts = Record<string, number>;

export const unserialize = (s: string, counts: Counts = {}): unknown => {
  let p = 0;
  const cache: unknown[] = [];
  const scache: string[] = [];
  const bump = (k: string) => (counts[k] = (counts[k] ?? 0) + 1);
  const readInt = (): number => {
    const m = /^-?\d+/.exec(s.slice(p, p + 24));
    if (!m) throw new Error(`int expected at ${p}`);
    p += m[0].length;
    return Number(m[0]);
  };
  const readFloat = (): number => {
    const m = /^[-+0-9.eE]+/.exec(s.slice(p, p + 40));
    if (!m) throw new Error(`float expected at ${p}`);
    p += m[0].length;
    return Number(m[0]);
  };
  const run = (): unknown => {
    const c = s[p++];
    switch (c) {
      case "n": return null;
      case "t": return true;
      case "f": return false;
      case "z": return 0;
      case "i": return readInt();
      case "d": return readFloat();
      case "k": bump("NaN"); return Number.NaN;
      case "m": return -Infinity;
      case "p": return Infinity;
      case "y": {
        const len = readInt();
        if (s[p++] !== ":") throw new Error(`: expected at ${p}`);
        const raw = s.slice(p, p + len);
        p += len;
        let str: string;
        try {
          str = decodeURIComponent(raw);
        } catch {
          str = raw;
          bump("badUrlString");
        }
        scache.push(str);
        return str;
      }
      case "R": return scache[readInt()];
      case "r": return cache[readInt()];
      case "a": {
        const a: unknown[] = [];
        cache.push(a);
        for (;;) {
          const d = s[p];
          if (d === "h") { p++; return a; }
          if (d === "u") { p++; const n = readInt(); for (let i = 0; i < n; i++) a.push(null); continue; }
          a.push(run());
        }
      }
      case "o": {
        const o: Record<string, unknown> = {};
        cache.push(o);
        while (s[p] !== "g") { const k = run() as string; o[k] = run(); }
        p++;
        return o;
      }
      case "b": {
        bump("StringMap");
        const m = new HxMap();
        cache.push(m);
        while (s[p] !== "h") { const k = run() as string; m.h[k] = run(); }
        p++;
        return m;
      }
      case "q": {
        bump("IntMap");
        const m = new HxMap();
        cache.push(m);
        while (s[p] === ":") { p++; const k = readInt(); m.h[k] = run(); }
        if (s[p++] !== "h") throw new Error(`h expected at ${p}`);
        return m;
      }
      case "l": {
        bump("List");
        const a: unknown[] = [];
        cache.push(a);
        while (s[p] !== "h") a.push(run());
        p++;
        return a;
      }
      case "v": {
        bump("Date");
        let d: Date;
        if (/^\d{4}-/.test(s.slice(p, p + 5))) { d = new Date(s.slice(p, p + 19).replace(" ", "T")); p += 19; }
        else d = new Date(readFloat());
        cache.push(d);
        return d;
      }
      default:
        throw new Error(`unsupported Haxe tag ${JSON.stringify(c)} at ${p - 1}: ${s.slice(p - 1, p + 40)}`);
    }
  };
  const v = run();
  if (p !== s.length) bump("trailingChars");
  return v;
};
