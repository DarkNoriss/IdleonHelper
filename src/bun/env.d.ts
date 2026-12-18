// The Electrobun SDK, checked from source in .hutch/devkit, uses the worker
// global `self` (the main process runs in a Bun worker). bun-types does not
// declare it, so declare the two members the SDK touches.
declare var self: {
  addEventListener(
    type: "message",
    listener: (event: MessageEvent) => void
  ): void;
  postMessage(message: unknown): void;
};
