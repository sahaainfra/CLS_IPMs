import { useEffect, useState } from "react";
export async function revisionRequest(path, body = undefined, key = undefined) {
  const res = await fetch(
    // A path from the root is the route of a module.
    "/api/v1" + (path.startsWith("/") ? path : "/core/" + path),
    body === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": key ?? crypto.randomUUID(),
          },
          body: JSON.stringify(body),
        },
  );
  if (!res.ok)
    throw Object.assign(Error("Revision request failed"), {
      status: res.status,
    });
  return (await res.json()).data;
}
export function useRevisionRead(path) {
  const [state, set] = useState(null),
    [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    if (path)
      revisionRequest(path)
        .then((data) => {
          if (active) set({ data, path });
        })
        .catch(() => {
          if (active) set({ path, error: true });
        });
    return () => {
      active = false;
    };
  }, [path, attempt]);
  return {
    ...(state?.path === path ? state : {}),
    reload: () => {
      set(null);
      retry((n) => n + 1);
    },
  };
}
export const historyPath = (entityType, entityKey) =>
  "revisions?" + new URLSearchParams({ entityType, entityKey });
