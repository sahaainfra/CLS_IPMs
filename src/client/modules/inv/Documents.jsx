import { useState } from "react";
import { FileImage, FileText, Printer } from "lucide-react";
import {
  issuesPath,
  requisitionsPath,
  returnsPath,
} from "../../../shared/stores";
import { useServerData } from "../../platform/shell/useNavigation";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { PhotoField } from "../../platform/forms/capture";
import { sendFile } from "../../platform/files/upload";
import { fullDate } from "../fin/words";
// The papers of an issue or a return, each opened or printed in its place.
const place = {
  SLIP: [issuesPath, "inv/issues/"],
  RETURN_NOTE: [returnsPath, "inv/returns/"],
  REQUISITION: [requisitionsPath],
};
export function Documents({
  path,
  id,
  version,
  project,
  go,
  hasPath,
  language,
  t,
}) {
  const [printing, print] = useState(null),
    { data } = useServerData(
      true,
      path + "/documents",
      "",
      undefined,
      String(version),
      true,
    );
  if (!data?.rows.length) return null;
  return (
    <section className="panel padBox storesDocs">
      <h2>{t("Documents")}</h2>
      <ul>
        {data.rows.map((r) => {
          const [page, base] = place[r.kind] ?? [];
          return (
            <li key={r.kind + r.id}>
              <span>
                {r.kind === "PHOTO" ? (
                  <FileImage size={16} aria-hidden="true" />
                ) : (
                  <FileText size={16} aria-hidden="true" />
                )}
                <b>{t(r.title)}</b>
              </span>
              <small>
                {[
                  r.reference ?? [r.by, r.mobile].filter(Boolean).join(" "),
                  fullDate(r.at),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              <div>
                {page && r.id !== id && hasPath(page) && (
                  <button
                    type="button"
                    onClick={() => go(page, "All", r.id, project)}
                  >
                    {t("Open")}
                  </button>
                )}
                {base && (
                  <button type="button" onClick={() => print({ ...r, base })}>
                    <Printer size={16} aria-hidden="true" /> {t("Print")}
                  </button>
                )}
                {!page && r.open && (
                  <a
                    className="procCall"
                    href={r.open}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("Open")}
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {printing && (
        <PrintSheet
          path={printing.base + printing.id + "/print"}
          fileName={printing.reference + ".pdf"}
          language={language}
          close={() => print(null)}
          t={t}
        />
      )}
    </section>
  );
}
// Photos wait in the form until it is sent. A photo that has gone up keeps its
// number, so a second press does not send it again.
export const takePhoto = (purpose, photo) => ({
  purpose,
  photo,
  key: crypto.randomUUID(),
  sent: {},
});
export const sendPhotos = (photos) =>
  Promise.all(
    photos.map(async (p) => {
      p.sent.id ??= (await sendFile({ ...p.photo, key: p.key })).id;
      return { purpose: p.purpose, fileId: p.sent.id };
    }),
  );
export function usePhotos() {
  const [photos, set] = useState([]);
  return {
    photos,
    add: (purpose, photo) => set((all) => [...all, takePhoto(purpose, photo)]),
    send: () => sendPhotos(photos),
  };
}
export function PhotoRow({ actor, project, purposes, taken, t }) {
  return (
    <div className="storesPhotos">
      {purposes.map(([purpose, label]) => (
        <div key={purpose}>
          <PhotoField
            label={t(label)}
            language={actor.language}
            context={{ projectId: project, purpose }}
            receive={(photo) => taken.add(purpose, photo)}
          />
          {taken.photos
            .filter((p) => p.purpose === purpose)
            .map((p) => (
              <span key={p.key} className="storesTaken">
                {p.photo.photo && <img src={p.photo.photo} alt={t(label)} />}
                <small>{t("Photo added")}</small>
              </span>
            ))}
        </div>
      ))}
    </div>
  );
}
