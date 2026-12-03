let updating = false;
const listeners = new Set();
const STATUS_RETRY_MS = 10_000;
const STATUS_TIMEOUT_MS = 20_000;

export function setSystemUpdating(value) {
  updating = Boolean(value);
  for (const listener of listeners) listener(updating);
}
export function subscribeSystemUpdating(listener) { listeners.add(listener); return () => listeners.delete(listener); }
export function assertSystemAvailable() {
  if (!updating) return;
  const error = new Error("System under update, please wait");
  error.status = 503; error.code = "PT503";
  throw error;
}

export function pollSystemStatus(loadStatus, onUnavailable) {
  let pending;
  let retryTimer;
  let stopped = false;

  async function check() {
    if (stopped || pending) return;
    clearTimeout(retryTimer);
    const request = new AbortController();
    pending = request;
    const timeout = setTimeout(() => request.abort(), STATUS_TIMEOUT_MS);
    try {
      const status = await loadStatus({ signal: request.signal });
      if (typeof status?.updating !== "boolean") throw new Error("Invalid system status");
      if (!stopped) setSystemUpdating(status.updating);
    } catch {
      if (!stopped) onUnavailable();
    } finally {
      clearTimeout(timeout);
      pending = null;
      if (!stopped) retryTimer = setTimeout(check, STATUS_RETRY_MS);
    }
  }

  check();
  return {
    check,
    stop() {
      stopped = true;
      clearTimeout(retryTimer);
      pending?.abort();
    },
  };
}
