// The drawings that a person opened stay on the phone, to read them without
// signal. Each keeps its revision and the time it was last checked.
import { ownerKey } from "./syncQueue";
const most = 40;
/** @returns {Promise<any>} */
async function shelf(mode, operation) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("cls-drawings", 1);
    request.onupgradeneeded = () =>
      request.result
        .createObjectStore("drawings", { keyPath: ["owner", "revisionId"] })
        .createIndex("owner", "owner");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return new Promise((resolve, reject) => {
    const tx = db.transaction("drawings", mode),
      request = operation(tx.objectStore("drawings"));
    tx.oncomplete = () => {
      db.close();
      resolve(request.result);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error);
    };
  });
}
// Newest first, of this person only.
export const keptDrawings = async (actor) =>
  (await shelf("readonly", (s) => s.index("owner").getAll(ownerKey(actor)))).sort(
    (a, b) => b.checkedAt.localeCompare(a.checkedAt),
  );
export const keptDrawing = (actor, revisionId) =>
  shelf("readonly", (s) => s.get([ownerKey(actor), revisionId]));
// `state` is what the server said of the revision just now.
export async function keepDrawing(actor, state, file) {
  const owner = ownerKey(actor);
  await shelf("readwrite", (s) =>
    s.put({ ...state, owner, file, checkedAt: new Date().toISOString() }),
  );
  for (const old of (await keptDrawings(actor)).slice(most))
    await shelf("readwrite", (s) => s.delete([owner, old.revisionId]));
}
// Back on line: what the server says now stands beside each kept drawing.
export async function markChecked(actor, states) {
  for (const state of states) {
    const kept = await keptDrawing(actor, state.revisionId);
    if (kept) await keepDrawing(actor, state, kept.file);
  }
}
