// Test helper: the built backend (`bun run build:backend`) as a child
// process, sent raw wire requests. Tests that need it skip when it is absent.

import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Subprocess } from "bun";

export const BACKEND = join(
  import.meta.dir,
  "../../../resources/backend/IdleonHelperBackend.exe"
);

export const hasBackend = (): boolean => existsSync(BACKEND);

export type Reply = {
  id: string;
  ok: boolean;
  result?: unknown;
  error?: { code: string; message: string };
};

export type TestBackend = {
  /** Sends one request (id, runId and deadline filled in) and resolves its reply. */
  send: (op: string, args: object) => Promise<Reply>;
  stop: () => Promise<void>;
};

export const startTestBackend = (): TestBackend => {
  const backend: Subprocess<"pipe", "pipe", "ignore"> = Bun.spawn([BACKEND], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "ignore",
    windowsHide: true,
  });
  const waiting = new Map<string, (reply: Reply) => void>();
  let ids = 0;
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
  return {
    send: (op, args) => {
      const id = `req-${ids++}`;
      const reply = new Promise<Reply>((resolve) => waiting.set(id, resolve));
      void backend.stdin.write(
        `${JSON.stringify({ id, runId: "offline", op, deadlineMs: 10_000, ...args })}\n`
      );
      void backend.stdin.flush();
      return reply;
    },
    stop: async () => {
      void backend.stdin.end();
      await backend.exited;
    },
  };
};
