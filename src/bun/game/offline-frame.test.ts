// Offline matching (ADR 0006) end to end: the built backend reads a saved
// Frame file instead of capturing the Game window, and cuts templates out of
// it. The fixture Frame is drawn here, so it holds nothing of an account.
// Needs the published backend (`bun run build:backend`); skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import type { Subprocess } from "bun";

const BACKEND = join(
  import.meta.dir,
  "../../../resources/backend/IdleonHelperBackend.exe"
);

type Rgb = [number, number, number];

/** One PNG chunk: length, type, data, CRC. */
const chunk = (type: string, data: Buffer): Buffer => {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(Bun.hash.crc32(body), 8 + data.length);
  return out;
};

/** Encodes an RGB image as a PNG (8-bit, no filtering). */
const encodePng = (
  width: number,
  height: number,
  pixel: (x: number, y: number) => Rgb
): Buffer => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      rows.set(pixel(x, y), y * (1 + width * 3) + 1 + x * 3);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
};

/**
 * The fixture Frame: grey noise (never pure black), with one red patch whose
 * inside is noisy too, so a crop of it matches in one place only.
 */
const PATCH = { x: 60, y: 40, width: 24, height: 20 };
const fixtureFrame = (): Buffer => {
  let seed = 12345;
  const next = (): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % 160;
  };
  return encodePng(200, 120, (x, y): Rgb => {
    const v = 40 + next();
    const inPatch =
      x >= PATCH.x &&
      x < PATCH.x + PATCH.width &&
      y >= PATCH.y &&
      y < PATCH.y + PATCH.height;
    return inPatch && (x + y) % 3 !== 0 ? [230, 20 + (v % 40), 20] : [v, v, v];
  });
};

/** Red passes, grey does not. */
const RED = {
  kind: "hsv",
  lower: { h: 0, s: 150, v: 150 },
  upper: { h: 10, s: 255, v: 255 },
} as const;

type Reply = {
  id: string;
  ok: boolean;
  result?: unknown;
  error?: { code: string; message: string };
};

describe.skipIf(!existsSync(BACKEND))(
  "offline matching on a saved Frame",
  () => {
    let dir: string;
    let frame: string;
    let backend: Subprocess<"pipe", "pipe", "ignore">;
    const waiting = new Map<string, (reply: Reply) => void>();
    let ids = 0;

    beforeAll(() => {
      dir = mkdtempSync(join(tmpdir(), "offline-frame-"));
      frame = join(dir, "frame.png");
      writeFileSync(frame, fixtureFrame());
      backend = Bun.spawn([BACKEND], {
        stdin: "pipe",
        stdout: "pipe",
        stderr: "ignore",
        windowsHide: true,
      });
      void (async () => {
        const decoder = new TextDecoder();
        let buffer = "";
        for await (const bytes of backend.stdout) {
          buffer += decoder.decode(bytes, { stream: true });
          let newline: number;
          while ((newline = buffer.indexOf("\n")) !== -1) {
            const line = buffer.slice(0, newline).trim();
            buffer = buffer.slice(newline + 1);
            const message = JSON.parse(line) as Reply;
            waiting.get(message.id)?.(message);
          }
        }
      })();
    });

    afterAll(async () => {
      void backend.stdin.end();
      await backend.exited;
      rmSync(dir, { recursive: true, force: true });
    });

    const send = (op: string, args: object): Promise<Reply> => {
      const id = `req-${ids++}`;
      const reply = new Promise<Reply>((resolve) => waiting.set(id, resolve));
      void backend.stdin.write(
        `${JSON.stringify({ id, runId: "offline", op, deadlineMs: 10_000, ...args })}\n`
      );
      void backend.stdin.flush();
      return reply;
    };

    const centre = {
      x: PATCH.x + PATCH.width / 2,
      y: PATCH.y + PATCH.height / 2,
    };

    test("a template cut from the Frame is found on it again, scoring about 1", async () => {
      const saveTo = join(dir, "patch.png");
      const reply = await send("template", { frame, region: PATCH, saveTo });
      expect(reply.ok).toBe(true);
      const result = reply.result as {
        path: string;
        frame: string;
        check: { sightings: { point: object; score: number }[]; best: number };
      };
      expect(result.path).toBe(saveTo);
      expect(result.frame).toBe(frame);
      expect(existsSync(saveTo)).toBe(true);
      expect(result.check.best).toBeGreaterThan(0.99);
      expect(result.check.sightings[0]!.point).toEqual(centre);

      const look = await send("look", {
        frame,
        debug: false,
        targets: {
          patch: {
            image: saveTo,
            matcher: { kind: "gray" },
            region: null,
            threshold: 0.95,
          },
        },
      });
      expect(look.ok).toBe(true);
      const found = look.result as {
        sightings: Record<string, { point: object; score: number }[]>;
        best: Record<string, number>;
      };
      expect(found.sightings.patch!.map((s) => s.point)).toEqual([centre]);
      expect(found.best.patch).toBeGreaterThan(0.99);
    });

    test("a look whose region misses the patch answers no Sighting, with its best score", async () => {
      const saveTo = join(dir, "miss.png");
      await send("template", { frame, region: PATCH, saveTo });
      const look = await send("look", {
        frame,
        debug: false,
        targets: {
          target: {
            image: saveTo,
            matcher: { kind: "gray" },
            region: { x: 150, y: 80, width: 40, height: 30 },
            threshold: 0.9,
          },
        },
      });
      const result = look.result as {
        sightings: Record<string, unknown[]>;
        best: Record<string, number>;
      };
      expect(result.sightings.target).toEqual([]);
      expect(result.best.target).toBeLessThan(0.9);
    });

    test("an hsv template classifies the patch's region of the Frame", async () => {
      const saveTo = join(dir, "red-patch.png");
      const cut = await send("template", {
        frame,
        region: PATCH,
        matcher: RED,
        saveTo,
      });
      expect(cut.ok).toBe(true);
      const reply = await send("classify", {
        frame,
        regions: [PATCH, { x: 150, y: 80, width: 24, height: 20 }],
        templates: [saveTo],
        matcher: RED,
        threshold: 0.9,
        debug: false,
      });
      const { results } = reply.result as {
        results: { image: string | null; score: number }[];
      };
      expect(results.map((r) => r.image)).toEqual(["red-patch", null]);
      expect(results[0]!.score).toBeGreaterThan(0.99);
    });

    test("a snapshot of the Frame file is written filtered", async () => {
      const reply = await send("snapshot", {
        frame,
        matcher: { kind: "gray" },
      });
      expect(reply.ok).toBe(true);
      const { path } = reply.result as { path: string };
      expect(existsSync(path)).toBe(true);
      rmSync(path);
    });

    test("template refuses a path that is not a .png, and an existing file unless told to overwrite", async () => {
      const notPng = await send("template", {
        frame,
        region: PATCH,
        saveTo: join(dir, "patch.jpg"),
      });
      expect(notPng.error?.code).toBe("bad-request");

      const saveTo = join(dir, "twice.png");
      expect(
        (await send("template", { frame, region: PATCH, saveTo })).ok
      ).toBe(true);
      const again = await send("template", { frame, region: PATCH, saveTo });
      expect(again.error?.code).toBe("bad-request");
      expect(again.error?.message).toContain("overwrite");
      const overwrite = await send("template", {
        frame,
        region: PATCH,
        saveTo,
        overwrite: true,
      });
      expect(overwrite.ok).toBe(true);
    });

    test("a missing Frame file is not-found-file, a region outside the Frame bad-request", async () => {
      const missing = await send("look", {
        frame: join(dir, "nope.png"),
        debug: false,
        targets: {},
      });
      expect(missing.error?.code).toBe("not-found-file");
      const outside = await send("template", {
        frame,
        region: { x: 190, y: 0, width: 20, height: 20 },
        saveTo: join(dir, "outside.png"),
      });
      expect(outside.error?.code).toBe("bad-request");
    });
  }
);
