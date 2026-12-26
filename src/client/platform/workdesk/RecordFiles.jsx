import { Voice } from "../../modules/updates/Voice";
import { SharePhoto } from "../messages/Thread";
import { useEffect, useRef, useState } from "react";
import { Plus, FileText, MapPin } from "lucide-react";
import { PhotoField } from "../forms/capture";
import { request, sendFile, uploadFile, useFiles } from "../files/upload";
import { discard, pendingFiles, syncItem } from "../device/syncQueue";
import { words, purposes } from "../../modules/files/labels";
import { displayTime } from "../../modules/workflow/labels";
import "./recordFiles.css";

function Purpose({ t, value, change, all = false }) {
  return (
    <label>
      {t("purpose")}
      <select value={value} onChange={(e) => change(e.target.value)}>
        {all && <option value="">{t("all")}</option>}
        {purposes.map((p) => (
          <option key={p} value={p}>
            {t(p)}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Sheet({ children, close, label, busy = false }) {
  const dialog = useRef(null);
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  return (
    <dialog
      className="proofSheet"
      ref={dialog}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <h2>{label}</h2>
      {children}
    </dialog>
  );
}
function AddProof({ actor, context, language, kind, close,captionTitle }) {
  const t = words(language);
  const [purpose, change] = useState(context.entityType==="bud_documents"?"OTHER":kind==="MILESTONE"?"MILESTONE":["AGREEMENT","CLAUSE_PHOTO"].includes(kind)?"OTHER":"PROGRESS"),
    [attachment, receive] = useState(null),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(false);
  async function save(e) {
    e.preventDefault();
    const { site_id, activity_code, caption } = Object.fromEntries(
      new FormData(e.currentTarget),
    );
    setBusy(true);
    try {
      await uploadFile(
        actor,
        {
          file: attachment.file,
          facts: {
            ...attachment.facts,
            purpose,
            site_id: site_id || undefined,
            activity_code: activity_code || undefined,
          },
        },
        kind,
        String(caption),
      );
      close();
    } catch (err) {
      if (err.status) close();
      else {
        fail(true);
        setBusy(false);
      }
    }
  }
  return (
    <Sheet label={t("add")} close={close} busy={busy}>
      <form onSubmit={save}>
        {context.entityType!=="bud_documents"&&kind!=="PROGRESS"&&kind!=="MILESTONE"&&kind!=="AGREEMENT"&&kind!=="CLAUSE_PHOTO"&&<Purpose {...{ t, value: purpose, change }} />}
        <div className="proofTools">
          {[false, true].map((gallery) => (
            <PhotoField
              key={String(gallery)}
              {...{ gallery, language, receive }}
              context={{ ...context, purpose }}
              label={t(gallery ? "choose" : "camera")}
            />
          ))}
        </div>
        {["wf_instance", "hr_cover"].includes(context.entityType) && (
          <Voice {...{ receive, context, language }} />
        )}
        {attachment?.photo && (
          <img src={attachment.photo} alt={attachment.file.name} />
        )}
        <small>
          {attachment?.file.name ?? t("invalid")} · {t("stamp")}
        </small>
        <label>
          {t("site")}
          <input name="site_id" maxLength={64} />
        </label>
        <label>
          {t("activity")}
          <input name="activity_code" maxLength={64} />
        </label>
        <label>
          {t("caption")}
          <input name="caption" defaultValue={captionTitle} maxLength={500} />
        </label>
        {error && <p role="alert">{t("failed")}</p>}
        <div className="proofTools">
          <button type="button" disabled={busy} onClick={close}>
            {t("cancel")}
          </button>
          <button className="primary" disabled={busy || !attachment}>
            {t(busy ? "busy" : "save")}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
export function usePhotoQueue(actor, project) {
  const [items, set] = useState([]);
  useEffect(() => {
    if (!actor) return;
    let current = true;
    const update = () =>
      pendingFiles(actor)
        .then((rows) => {
          if (current)
            set(
              rows.filter(
                (i) =>
                  !i.milestone && !i.punch &&
                  !i.rmc && !i.dayClose && !i.plant && !i.paper && !i.grn &&
                  i.file?.type.startsWith("image/") &&
                  (!project || i.facts.projectId === project),
              ),
            );
        })
        .catch(() => {});
    update();
    window.addEventListener("cls-file-queue", update);
    return () => {
      current = false;
      window.removeEventListener("cls-file-queue", update);
    };
  }, [actor, project]);
  return items;
}
function Queue({ actor, entityType, entityId, t }) {
  const [items, set] = useState([]);
  useEffect(() => {
    let current = true;
    const update = () =>
      pendingFiles(actor)
        .then((rows) => {
          if (current)
            set(
              rows.filter(
                (i) =>
                  i.facts?.entityType === entityType &&
                  String(i.facts.entityId) === String(entityId),
              ),
            );
        })
        .catch(() => {});
    update();
    window.addEventListener("cls-file-queue", update);
    return () => {
      current = false;
      window.removeEventListener("cls-file-queue", update);
    };
  }, [actor, entityType, entityId]);
  return <QueueItems items={items} t={t} />;
}
export function QueueItems({ items, t }) {
  return items.map((item) => (
    <div key={item.key} className="proofQueue panel padBox" role="status">
      <strong>{item.file.name}</strong> ·{" "}
      {t(item.blocked ? "blocked" : "pending")}
      <div className="proofTools">
        <button onClick={() => syncItem(item, sendFile).catch(() => {})}>
          {t("retry")}
        </button>
        {item.blocked && (
          <button onClick={() => discard(item)}>{t("discard")}</button>
        )}
      </div>
    </div>
  ));
}
export function Grid({ query, language, record = false, actor = null }) {
  const t = words(language);
  const [preview, view] = useState(null),
    [target, remove] = useState(null),
    [busy, setBusy] = useState(false),
    [failed, fail] = useState(false);
  async function unlink(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await request("record-files/" + target.linkId, "DELETE", {
        reason: new FormData(e.currentTarget).get("reason"),
      });
      remove(null);
      query.reload();
    } catch {
      fail(true);
    } finally {
      setBusy(false);
    }
  }
  if (query.error) return <button onClick={query.reload}>{t("retry")}</button>;
  if (!query.data) return <p role="status">{t("loading")}</p>;
  if (!query.data.length) return <p>{t("empty")}</p>;
  return (
    <>
      <div className="proofGrid">
        {query.data.map((file) => {
          const m = file.meta;
          return (
            <article className="panel" key={file.id}>
              {file.thumbnailUrl ? (
                <button
                  className="proofThumb"
                  aria-label={t("preview") + " " + file.name}
                  onClick={() => view(file)}
                >
                  <img src={file.thumbnailUrl} alt="" />
                </button>
              ) : (
                <FileText />
              )}
              <div>
                <strong>{t(m.purpose)}</strong>
                {file.caption && <span>{file.caption}</span>}
                {m.taken_at && (
                  <small>
                    {t("taken")} · {displayTime(m.taken_at, language)}
                  </small>
                )}
                {file.thumbnailUrl && (
                  <small>
                    <MapPin size={14} /> {m.site_id && m.site_id + " · "}
                    {m.lat == null
                      ? t("gps")
                      : [m.lat, m.lng]
                          .map((n) => (n / 1e6).toFixed(5))
                          .join(", ")}
                  </small>
                )}
                <small>
                  {t("by")} · {file.uploadedBy}
                </small>
                {!!(m.time_mismatch || m.gps_mismatch) && (
                  <b role="alert">{t("mismatch")}</b>
                )}
                <a href={file.downloadUrl} download={file.name}>
                  {file.name}
                </a>
                {record &&
                  actor?.permissions.includes("core.file.attach") &&
                  actor.flags.includes("ff.ui.p0307") &&
                  m.created_by === actor.userId &&
                  m.project_id &&
                  m.taken_at &&
                  file.previewUrl && <SharePhoto actor={actor} file={file} />}
                {record && file.canRemove && (
                  <button
                    onClick={() => {
                      fail(false);
                      remove(file);
                    }}
                  >
                    {t("remove")}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {preview && (
        <Sheet label={preview.name} close={() => view(null)}>
          <img src={preview.previewUrl} alt={t("preview")} />
          <small>
            {t("received")} · {displayTime(preview.received_at, language)}
          </small>
          <div className="proofTools">
            <a href={preview.downloadUrl} download={preview.name}>
              {t("download")}
            </a>
            <button onClick={() => view(null)}>{t("close")}</button>
          </div>
        </Sheet>
      )}
      {target && (
        <Sheet label={target.name} close={() => remove(null)} busy={busy}>
          <form onSubmit={unlink}>
            <label>
              {t("reason")}
              <input name="reason" required pattern=".*\S.*" maxLength={1000} />
            </label>
            {failed && <p role="alert">{t("failed")}</p>}
            <div className="proofTools">
              <button
                type="button"
                disabled={busy}
                onClick={() => remove(null)}
              >
                {t("cancel")}
              </button>
              <button disabled={busy}>{t("remove")}</button>
            </div>
          </form>
        </Sheet>
      )}
    </>
  );
}
export function RecordFiles({
  actor,
  projectId,
  entityType,
  entityId,
  language = "en",
  canAttach = true,
  kind = "PROOF",
  addLabel = "",captionTitle="",startOpen=false,
}) {
  const t = words(language),
    [add, open] = useState(startOpen);
  const query = useFiles(
    "record-files?" + new URLSearchParams({ entityType, entityId }),
  );
  return (
    <section className="proofs">
      {canAttach && actor.permissions.includes("core.file.attach") && (
        <button className="primary" onClick={() => open(true)}>
          <Plus size={18} />
          {addLabel||t("add")}
        </button>
      )}
      <Queue {...{ actor, entityType, entityId, t }} />
      {add && (
        <AddProof
          {...{ actor, language, kind,captionTitle }}
          context={{ projectId, entityType, entityId }}
          close={() => open(false)}
        />
      )}
      <Grid {...{ query, language, actor }} record />
    </section>
  );
}
export function SitePhotos({ projectId, language }) {
  const t = words(language),
    [filters, set] = useState({ purpose: "", from: "", to: "", page: 1 });
  const update = (key, value) => set({ ...filters, page: 1, [key]: value });
  const query = useFiles(
    "photos?" +
      new URLSearchParams(
        Object.entries({ projectId, ...filters })
          .filter(([, v]) => v)
          .map(([k, v]) => [k, String(v)]),
      ),
  );
  return (
    <section className="proofs">
      <div className="proofTools">
        <Purpose
          t={t}
          value={filters.purpose}
          change={(v) => update("purpose", v)}
          all
        />
        {["from", "to"].map((k) => (
          <label key={k}>
            {t(k)}
            <input
              type="date"
              value={filters[k]}
              onChange={(e) => update(k, e.target.value)}
            />
          </label>
        ))}
      </div>
      <Grid {...{ query, language }} />
      <div className="proofTools">
        {filters.page > 1 && (
          <button onClick={() => update("page", filters.page - 1)}>
            {t("previous")}
          </button>
        )}
        {query.page?.total > filters.page * query.page?.size && (
          <button onClick={() => update("page", filters.page + 1)}>
            {t("more")}
          </button>
        )}
      </div>
    </section>
  );
}
