import { useEffect, useState } from "react";
import {
  discard,
  enqueue,
  ownerKey,
  pendingFiles,
  syncItem,
} from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";

// One queue read for the whole document. Drafts never change the server totals.
export function useDrafts(actor, project, path, done) {
  const [items, set] = useState([]);
  const owner = ownerKey(actor);
  useEffect(() => {
    if (!project) return;
    let current = true;
    const matches = (item) =>
      item.owner === owner &&
      item.stock?.project === project &&
      item.stock.path.startsWith(path);
    const read = () =>
      pendingFiles(actor)
        .then((rows) => {
          if (current) set(rows.filter(matches));
        })
        .catch(() => {});
    const synced = (event) => {
      if (!(event instanceof CustomEvent)) return;
      const { detail } = event;
      if (matches(detail.item)) done(detail.result);
    };
    read();
    window.addEventListener("cls-file-queue", read);
    window.addEventListener("cls-stock-synced", synced);
    return () => {
      current = false;
      window.removeEventListener("cls-file-queue", read);
      window.removeEventListener("cls-stock-synced", synced);
    };
  }, [owner, project, path]);
  return items.filter(
    (i) =>
      i.owner === owner &&
      i.stock.project === project &&
      i.stock.path.startsWith(path),
  );
}

export async function saveDraft(actor, project, path, body, photos) {
  const item = {
    key: crypto.randomUUID(),
    owner: ownerKey(actor),
    stock: {
      project,
      path,
      body,
      photos: photos.map(({ key, purpose, photo: { file, facts } }) => ({
        key,
        purpose,
        file,
        facts,
      })),
    },
  };
  await enqueue(item);
  try {
    await syncItem(item, sendFile);
  } catch (error) {
    // A synchronous refusal leaves the editable form and its evidence in place.
    await discard(item);
    throw error;
  }
}

export function Draft({ item, t, words = "" }) {
  return (
    <div className="panel padBox" role="status">
      {t(
        words ||
          (item.stock.path === "inv/issues"
            ? "Draft on this device. Not yet issued."
            : "Draft on this device. Not yet counted."),
      )}
      {item.blocked && (
        <div>
          {t("Server refused the draft.")}
          <button
            type="button"
            onClick={() => syncItem(item, sendFile).catch(() => {})}
          >
            {t("Retry")}
          </button>
          <button type="button" onClick={() => discard(item)}>
            {t("Discard draft")}
          </button>
        </div>
      )}
    </div>
  );
}
