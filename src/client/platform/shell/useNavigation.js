import { useEffect, useState } from "react";
import { api } from "../api/client.js";

export function useServerData(
  enabled,
  path,
  project = "",
  q = undefined,
  refresh = "",
  keepDuringRefresh = false,
) {
  const [result, set] = useState(null);
  const scope = JSON.stringify([enabled, path, project, q]);
  const key = JSON.stringify([scope, refresh]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const run = () =>
      api(path, {
        project,
        query: typeof q === "object" ? q : q === undefined ? undefined : { q },
        signal: controller.signal,
      })
        .then((data) => {
          if (!controller.signal.aborted) set({ key, scope, data });
        })
        .catch((error) => {
          if (controller.signal.aborted) return;
          // Without signal a page that is being refreshed keeps what it shows:
          // a form on it is not lost.
          set((last) =>
            keepDuringRefresh && !error.status && last?.data && last.scope === scope
              ? last
              : { key, error },
          );
        });
    const timer = setTimeout(
      () => {
        if (path === "ui/bell" && !navigator.onLine)
          window.addEventListener("online", run, { once: true });
        else run();
      },
      typeof q === "string" ? 150 : 0,
    );
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", run);
      controller.abort();
    };
  }, [key]);
  return result?.key === key || (keepDuringRefresh && result?.scope === scope) ? result : {};
}
export function useSearch(enabled, project, q) {
  const commands = useServerData(enabled, "ui/search/commands", project, q);
  const records = useServerData(enabled, "ui/search", project, q);
  return {
    commands: commands.data?.items ?? [],
    records: records.data?.items ?? [],
    error: commands.error || records.error,
  };
}

export function useFavourites(actor, scope, menu, local, saveLocal) {
  const [stored, set] = useState(null);
  const [pending, busy] = useState(false);
  const [error, report] = useState(null);
  const resource = "ui/favourites";
  const enabled = !!actor && !!menu;
  const owner = actor?.userId;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const signal = controller.signal;
    api(resource, { project: scope, signal })
      .then(async (data) => {
        if (signal.aborted) return;
        // Carry forward this account's earlier browser-only choices once.
        if (
          !data.saved &&
          localStorage.getItem("cls:" + owner + ":stars") !== null
        ) {
          const allowed = new Set(
            menu.groups.flatMap((group) => group.pages.map((p) => p.path)),
          );
          const paths = [...new Set(local.filter((path) => allowed.has(path)))];
          data = await api(resource, {
            project: scope,
            signal,
            method: "PUT",
            body: { paths },
          });
        }
        if (!signal.aborted) set({ owner, scope, paths: data.paths });
      })
      .catch((e) => {
        if (!signal.aborted) report(e);
      });
    return () => controller.abort();
  }, [enabled, scope, owner]);
  const paths = actor
    ? stored?.owner === owner && stored?.scope === scope
      ? stored.paths
      : []
    : local;
  async function toggle(path) {
    if (pending) return;
    const active = paths.includes(path);
    if (!actor) {
      saveLocal(active ? paths.filter((p) => p !== path) : [path, ...paths]);
      return;
    }
    busy(true);
    try {
      const result = await api(resource, {
        project: scope,
        method: active ? "DELETE" : "POST",
        body: { path },
      });
      set({ owner, scope, paths: result.paths });
      report(null);
    } catch (e) {
      report(e);
    } finally {
      busy(false);
    }
  }
  return {
    paths,
    toggle,
    error,
    pending:
      pending ||
      (!!actor && (stored?.owner !== owner || stored?.scope !== scope)),
  };
}
