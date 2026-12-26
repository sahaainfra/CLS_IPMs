import { useEffect } from "react";
import { useWordChanges } from "../../shared/words/live.js";
import { api } from "./api/client.js";
let active;
export function resetWords() {
  active = undefined;
  useWordChanges([]);
}
function stored(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(data?.changes) && Number.isSafeInteger(data.version))
      return data;
  } catch {
    /* Storage may be unavailable on a shared device. */
  }
  return { version: 0, changes: [] };
}
export function useLiveWords(actor, setActor) {
  const key =
    actor.wordsVersion == null
      ? null
      : "cls:words:" + JSON.stringify([actor.companyId, actor.userId]);
  useEffect(() => {
    if (!key) {
      resetWords();
      return;
    }
    let alive = true;
    if (active !== key) {
      active = key;
      useWordChanges(stored(key).changes);
      setActor((a) => (a === actor ? { ...a } : a));
    }
    async function refresh() {
      if (!navigator.onLine) return;
      const old = stored(key);
      try {
        const response = await api("core/words/live", {
          query: { since: String(old.version) },
        });
        if (!alive || active !== key) return;
        const entries = new Map();
        if (response.version >= old.version)
          for (const item of old.changes)
            entries.set(item.id + "|" + item.language, item);
        for (const item of response.changes)
          entries.set(item.id + "|" + item.language, item);
        const changes = [...entries.values()];
        useWordChanges(changes);
        try {
          localStorage.setItem(key, JSON.stringify({ ...response, changes }));
        } catch {
          /* Keep in memory. */
        }
        if (
          response.version !== old.version ||
          response.suggest !== old.suggest
        ) {
          if (response.note && response.changes.length)
            window.dispatchEvent(
              new CustomEvent("cls:words-changed", {
                detail: response.changes.at(-1),
              }),
            );
          setActor((a) =>
            a && a.companyId === actor.companyId && a.userId === actor.userId
              ? {
                  ...a,
                  wordsVersion: response.version,
                  wordSuggestions: response.suggest,
                }
              : a,
          );
        }
      } catch {
        /* Retain the last working language pack offline. */
      }
    }
    refresh();
    addEventListener("online", refresh);
    addEventListener("hashchange", refresh);
    return () => {
      alive = false;
      removeEventListener("online", refresh);
      removeEventListener("hashchange", refresh);
    };
  }, [key, actor.wordsVersion]);
}
