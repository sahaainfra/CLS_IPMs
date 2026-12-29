// Keys belong to the signed-in company and user. Blobs never enter localStorage.
export const ownerKey = (actor) =>
  encodeURIComponent(JSON.stringify([actor.companyId, actor.userId]));
const change = () => window.dispatchEvent(new Event("cls-file-queue"));
async function store(mode, operation) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("cls-proof-queue", 1);
    request.onupgradeneeded = () =>
      request.result
        .createObjectStore("pending", { keyPath: "key" })
        .createIndex("owner", "owner");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return new Promise((resolve, reject) => {
    const tx = db.transaction("pending", mode);
    const request = operation(tx.objectStore("pending"));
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
export const pendingFiles = (actor) =>
  store("readonly", (s) => s.index("owner").getAll(ownerKey(actor)));
export async function enqueue(item) {
  await store("readwrite", (s) => s.put(item));
  change();
}
export async function discard(item) {
  await store("readwrite", (s) => s.delete(item.key));
  change();
}
const active = new Map();
export function syncItem(item, send) {
  if (active.has(item.key)) return active.get(item.key);
  const promise = (async () => {
    if (!navigator.onLine) return { queued: true };
    try {
      const result = await send(item);
      await discard(item);
      if (item.stock)
        window.dispatchEvent(new CustomEvent("cls-stock-synced", { detail: { item, result } }));
      window.dispatchEvent(new Event("cls-files-synced"));
      return { queued: false, result };
    } catch (error) {
      if (error.status && error.status < 500 && error.status !== 401) {
        await enqueue({ ...item, blocked: true, words: error.message, fields: error.fields, conflict: error.conflict });
        throw error;
      }
      return { queued: true };
    }
  })().finally(() => active.delete(item.key));
  active.set(item.key, promise);
  return promise;
}
export async function flushFiles(actor, send) {
  if (!navigator.onLine) return;
  const items = await pendingFiles(actor);
  for (const item of items.sort((a, b) =>
    (a.punch?.phoneTime || a.rmc?.body.at || a.visit?.at || a.site?.madeAt || "").localeCompare(b.punch?.phoneTime || b.rmc?.body.at || b.visit?.at || b.site?.madeAt || "") || (a.rmc?.body.version||0)-(b.rmc?.body.version||0),
  )) {
    if (!item.blocked) await syncItem(item, send).catch(() => {});
  }
}
