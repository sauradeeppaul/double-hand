export function createScheduler(getSpeed = () => 'normal', { setTimeoutFn = setTimeout, clearTimeoutFn = clearTimeout } = {}) {
  let token = 0;
  const namedTimers = new Map();
  const pendingWaits = new Set();

  function cancelPendingWaits() {
    for (const entry of pendingWaits) {
      clearTimeoutFn(entry.id);
      entry.resolve(false);
    }
    pendingWaits.clear();
  }

  return {
    getToken() {
      return token;
    },

    nextToken() {
      token += 1;
      cancelPendingWaits();
      return token;
    },

    isCurrent(expectedToken) {
      return expectedToken === token;
    },

    wait(ms, expectedToken = token) {
      const mult = getSpeed() === 'fast' ? 0.45 : 1;
      const duration = Math.round(ms * mult);
      return new Promise(resolve => {
        if (expectedToken !== token) {
          resolve(false);
          return;
        }
        const entry = { id: null, resolve };
        entry.id = setTimeoutFn(() => {
          pendingWaits.delete(entry);
          resolve(expectedToken === token);
        }, duration);
        pendingWaits.add(entry);
      });
    },

    scheduleNamed(name, fn, ms) {
      if (namedTimers.has(name)) {
        clearTimeoutFn(namedTimers.get(name));
      }
      const id = setTimeoutFn(() => {
        namedTimers.delete(name);
        fn();
      }, ms);
      namedTimers.set(name, id);
    },

    clearNamed(name) {
      if (namedTimers.has(name)) {
        clearTimeoutFn(namedTimers.get(name));
        namedTimers.delete(name);
      }
    }
  };
}
