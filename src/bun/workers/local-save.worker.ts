// The Local save's reader (#459, ADR 0014), asked by `local-save-thread.ts`:
// it reads and unpacks some 10 MB, too long for the Bun main thread. Unlike
// the other workers it opens files itself, so that not even the bytes pass
// through that thread. It keeps its last answer while the files stand still.
import { createLocalSaveReader } from "../local-save/local-save";
import type { LocalSaveReading } from "../local-save/local-save";
import type { LocalSaveRequest } from "../local-save/local-save-thread";
import type {
  PlanningMessage,
  PlanningReply,
} from "../scripts/_shared/planning-thread";

// Bun's worker global scope; bun-types does not declare it.
declare var self: Worker;

if (Bun.isMainThread) {
  throw new Error("local-save.worker must be spawned as a Worker");
}

const readLocalSave = createLocalSaveReader();

self.addEventListener(
  "message",
  ({
    data: { id, request },
  }: MessageEvent<PlanningMessage<LocalSaveRequest>>) => {
    let reply: PlanningReply<LocalSaveReading>;
    try {
      reply = { id, answer: readLocalSave(request.dir) };
    } catch (error) {
      reply = {
        id,
        error: error instanceof Error ? error.name : "unknown error",
      };
    }
    self.postMessage(reply);
  }
);
