export const DEFAULT_AUTO_LOCK_MS = 4 * 60 * 1000;

export function createIdleTimer(options = {}) {
  const timeoutMs = Number(options.timeoutMs || DEFAULT_AUTO_LOCK_MS);
  const onTimeout = options.onTimeout;
  const schedule = options.setTimeoutFn || ((callback, delay) => globalThis.setTimeout(callback, delay));
  const cancel = options.clearTimeoutFn || ((handle) => globalThis.clearTimeout(handle));
  let handle = null;
  let running = false;

  function clear() {
    if (handle !== null) {
      cancel(handle);
      handle = null;
    }
  }

  function touch() {
    if (!running) return;
    clear();
    handle = schedule(() => {
      handle = null;
      if (running) onTimeout();
    }, timeoutMs);
  }

  function start() {
    running = true;
    touch();
  }

  function stop() {
    running = false;
    clear();
  }

  return {
    start,
    stop,
    touch,
    isRunning: () => running
  };
}
