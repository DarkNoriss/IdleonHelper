import { useSyncExternalStore } from "react";

// One shared 1s clock for countdowns. The clock reads Date.now() again when
// its first subscriber attaches, so a countdown that switches on long after
// mount starts from the current time rather than a stale one.
let now = Date.now();
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

const tick = () => {
  now = Date.now();
  for (const listener of listeners) {
    listener();
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  if (timer === null) {
    now = Date.now();
    timer = setInterval(tick, 1000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
};

const subscribeNone = () => () => {
  // inactive: nothing to tick
};

const getNow = () => now;

const getMinute = () => Math.floor(now / 60_000) * 60_000;

// The current minute's start in ms, re-rendering when the next one begins.
export const useMinute = (): number =>
  useSyncExternalStore(subscribe, getMinute, getMinute);

// Current time in ms, re-rendering once per second while `active`.
export const useNow = (active = true): number =>
  useSyncExternalStore(active ? subscribe : subscribeNone, getNow, getNow);
