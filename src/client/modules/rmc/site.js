import { useEffect, useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
// Only site reads stay in memory while signed in. Offline writes use the existing owner-bound queue.
const snapshots = new WeakMap();
export function useSiteData(actor, enabled, path, scope, query, attempt) {
  const [online, change] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => change(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  const site = [
    "rmc/receipt",
    "rmc/delivery-tickets",
    "rmc/requisitions",
    "workflow/protocol",
  ].includes(path);
  const fresh = useServerData(
    enabled && online && actor.userId,
    path,
    scope,
    query,
    attempt,
    true,
  );
  const key = JSON.stringify([scope, path, query]);
  useEffect(() => {
    if (!site || !enabled) return;
    if (!snapshots.has(actor)) snapshots.set(actor, new Map());
    if (fresh.data) snapshots.get(actor).set(key, fresh.data);
    if (fresh.error?.status === 403 || fresh.error?.status === 404)
      snapshots.get(actor).delete(key);
  }, [actor, key, enabled, site, fresh.data, fresh.error]);
  if (!enabled || online) return fresh;
  const data = snapshots.get(actor)?.get(key);
  return data
    ? { data, error: null }
    : { data: null, error: { state: "unavailable" } };
}
