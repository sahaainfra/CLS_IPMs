import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { defaults, preferenceErrors } from "../../../shared/preferences";
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
export function usePreferences(prefix, enabled, person) {
  const key = prefix + "preferences";
  const [prefs, set] = useState(() => {
    const cached = read(key, {
      ...defaults,
      textSize: read(prefix + "xl", false) ? "xl" : "normal",
      openGroups: read("cls:groups:" + person, defaults.openGroups),
    });
    return Object.keys(preferenceErrors(cached)).length
      ? defaults
      : { ...defaults, ...cached };
  });
  const [error, report] = useState(null);
  const current = useRef(prefs),
    modified = useRef(false),
    queue = useRef(Promise.resolve());
  function store(value) {
    current.current = value;
    set(value);
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* Keep the in-memory settings when storage is blocked. */
    }
  }
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    api(
      window.matchMedia("(max-width:767px)").matches
        ? "ui/device-settings"
        : "ui/preferences",
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted && !modified.current) store(data);
      })
      .catch((e) => {
        if (!controller.signal.aborted && e.state) report(e);
      });
    return () => controller.abort();
  }, [key, enabled]);
  function update(patch) {
    modified.current = true;
    const before = current.current;
    const next = { ...before, ...patch };
    store(next);
    if (!enabled) return;
    queue.current = queue.current.then(async () => {
      try {
        await api("ui/preferences", { method: "PATCH", body: patch });
        report(null);
      } catch (e) {
        if (e.status >= 400 && e.status < 500 && current.current === next) {
          store(before);
          report(e);
        }
      }
    });
  }
  return { prefs, update, error };
}
