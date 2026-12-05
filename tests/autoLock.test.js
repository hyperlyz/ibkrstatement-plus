import test from "node:test";
import assert from "node:assert/strict";
import { createIdleTimer, DEFAULT_AUTO_LOCK_MS } from "../src/autoLock.js";

function fakeScheduler() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => now,
    setTimeoutFn(callback, delay) {
      const id = nextId++;
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeoutFn(id) {
      timers.delete(id);
    },
    advance(ms) {
      now += ms;
      for (const [id, timer] of [...timers]) {
        if (timer.at <= now) {
          timers.delete(id);
          timer.callback();
        }
      }
    },
    pending: () => timers.size
  };
}

test("uses a four minute default timeout", () => {
  assert.equal(DEFAULT_AUTO_LOCK_MS, 240000);
});

test("fires after inactivity and resets on activity", () => {
  const scheduler = fakeScheduler();
  let locks = 0;
  const timer = createIdleTimer({
    timeoutMs: 1000,
    onTimeout: () => { locks += 1; },
    setTimeoutFn: scheduler.setTimeoutFn,
    clearTimeoutFn: scheduler.clearTimeoutFn
  });

  timer.start();
  scheduler.advance(999);
  assert.equal(locks, 0);
  timer.touch();
  scheduler.advance(999);
  assert.equal(locks, 0);
  scheduler.advance(1);
  assert.equal(locks, 1);
});

test("stopped timers never fire and touch is inert", () => {
  const scheduler = fakeScheduler();
  let locks = 0;
  const timer = createIdleTimer({
    timeoutMs: 1000,
    onTimeout: () => { locks += 1; },
    setTimeoutFn: scheduler.setTimeoutFn,
    clearTimeoutFn: scheduler.clearTimeoutFn
  });
  timer.start();
  timer.stop();
  scheduler.advance(5000);
  timer.touch();
  assert.equal(locks, 0);
  assert.equal(scheduler.pending(), 0);
  assert.equal(timer.isRunning(), false);
});
