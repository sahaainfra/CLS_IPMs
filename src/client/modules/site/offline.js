// Entries of Site work without signal. A page saves through useEntry(); the entry
// first goes into the queue of this phone, then to the server. A page never writes
// to the queue itself.
import { useEffect, useState } from "react";
import {
  discard,
  enqueue,
  ownerKey,
  pendingFiles,
  syncItem,
} from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
// The entries of this person on this phone, the oldest first.
export const waitingEntries = async (actor) =>
  (await pendingFiles(actor))
    .filter((x) => x.site)
    .sort((a, b) => a.site.madeAt.localeCompare(b.site.madeAt));
/**
 * Saves one entry. `path` and `method` are the call of the API, `record` names the
 * record that it changes ("labour/<id>") or makes ("labour/LVR-A/2026-12-18/SUB"),
 * and a later save of the same record takes the place of one that waits: a step that
 * must not be lost (start, then progress) needs a `record` of its own,
 * `name` is what the person reads in the list, `projectId` the project. `photos` are
 * the attachments of the camera part ({file, facts}); the server gets their ids as
 * photoIds. The answer is {queued: true} or {queued: false, result}.
 */
export async function saveEntry(
  actor,
  { path, method, body, record, name, projectId, photos = [] },
) {
  const item = {
    key: crypto.randomUUID(),
    owner: ownerKey(actor),
    site: {
      path,
      method,
      body,
      photos,
      record,
      name,
      projectId,
      madeAt: new Date().toISOString(),
      // Made with signal. The server still calls it an entry without signal when
      // it comes late.
      direct: navigator.onLine,
    },
  };
  // A second save of the same record before the first went out takes its place.
  for (const old of await waitingEntries(actor))
    if (old.site.record === record && old.site.path === path && !old.blocked)
      await discard(old);
  await enqueue(item);
  return syncItem(item, sendFile);
}
// The version of the phone goes over the version that the person now sees. It is a
// new request, so the server does not take it for the one that it refused.
export async function keepMine(item) {
  const next = {
    ...item,
    key: crypto.randomUUID(),
    blocked: false,
    conflict: undefined,
    site: {
      ...item.site,
      body: {
        ...item.site.body,
        ...(item.conflict && { version: item.conflict.current.version }),
      },
    },
  };
  await enqueue(next);
  await discard(item);
  return syncItem(next, sendFile);
}
export const takeServers = discard;
export function useEntries(actor) {
  const [rows, set] = useState([]);
  useEffect(() => {
    let active = true;
    const read = () =>
      waitingEntries(actor)
        .then((all) => active && set(all))
        .catch(() => {});
    read();
    window.addEventListener("cls-file-queue", read);
    return () => {
      active = false;
      window.removeEventListener("cls-file-queue", read);
    };
  }, [actor]);
  return rows;
}
