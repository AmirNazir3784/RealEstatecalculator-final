import { useCallback, useEffect, useState } from "preact/hooks";

/**
 * Load required store slices via `App.store.ensureLoaded(deps)` and
 * keep a fresh snapshot of `App.store.getState()` across sync updates.
 */
export function useStoreDeps(deps = []) {
  const depsKey = deps.join("|");
  const [tick, setTick] = useState(0);
  const [loading, setLoading] = useState(deps.length > 0);
  const [error, setError] = useState(null);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    const store = window.App && window.App.store;
    if (!store || typeof store.ensureLoaded !== "function" || deps.length === 0) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    Promise.resolve(store.ensureLoaded(deps))
      .then(() => {
        if (!cancelled) {
          setLoading(false);
          setTick((n) => n + 1);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoading(false);
          setError(err instanceof Error ? err : new Error(String(err)));
        }
      });

    return () => { cancelled = true; };
  }, [depsKey]);

  useEffect(() => {
    const store = window.App && window.App.store;
    if (!store || typeof store.onSyncStateChange !== "function") return;
    const unsub = store.onSyncStateChange((info) => {
      if (info && info.status === "synced") {
        setTick((n) => n + 1);
      }
    });
    return typeof unsub === "function" ? unsub : undefined;
  }, []);

  const store = window.App && window.App.store;
  const state = store && typeof store.getState === "function" ? store.getState() : null;

  return { state, loading, error, reload, version: tick };
}
