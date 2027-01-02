// What the pages of the money and the records of tenders share: a row of a list, the
// sheet that asks, and the files of a paper.
import { FileText, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../../platform/api/client";
import { uploadFile, useFiles } from "../../../platform/files/upload";
import { PhotoField } from "../../../platform/forms/capture";
import { Card, None } from "../tenderParts";
/** One row: what it is, its state at the end, and its facts below. Empty facts stay out.
 *  @param {any} props */
export const Entry = ({ id, number, more = "", name = "", small = "", end, facts = [], open = null }) => {
  const body = (
    <>
      <span className="tdrRowMain">
        <b>
          {number} {more && <small>{more}</small>}
        </b>
        {name && <span className="tdrRowName">{name}</span>}
        {small && <small>{small}</small>}
      </span>
      <span className="tdrRowEnd">{end}</span>
      <span className="tdrRowFacts">
        {facts
          .filter((f) => f && f[1] !== null && f[1] !== undefined && f[1] !== "" && f[1] !== "—")
          .map(([label, value]) => (
            <span key={label}>
              <small>{label}</small>
              {value}
            </span>
          ))}
      </span>
    </>
  );
  return (
    <li data-entry={id}>
      {open ? (
        <button type="button" className="workRow tdrRow" onClick={open}>
          {body}
        </button>
      ) : (
        <div className="tdrRow tdrStill">{body}</div>
      )}
    </li>
  );
};
export const Entries = ({ empty, children }) => (
  <section className="rateCard tdrRegister">
    {!children.length && <None>{empty}</None>}
    <ul>{children}</ul>
  </section>
);
export const paise = (text) => {
  const clean = String(text ?? "").replace(/[₹,\s]/g, "");
  if (!clean) return null;
  return /^\d{1,13}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : NaN;
};
/** The sheet that asks before something is saved. `save` gets the form and the key of this
 *  request; the same key goes again only when the answer is not known.
 *  @param {any} props */
export function AskSheet({ title, action, close, done, save, children, t }) {
  const ref = useRef(null),
    request = useRef(crypto.randomUUID()),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  async function send(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    lock(true);
    fail("");
    try {
      done(await save((name) => String(form.get(name) ?? "").trim(), request.current));
    } catch (x) {
      if (x.status) request.current = crypto.randomUUID();
      fail(x.message);
      lock(false);
    }
  }
  return (
    <dialog ref={ref} className="kitSheet rateSheet" aria-label={title} onClose={close}>
      <div className="heading">
        <h2>{title}</h2>
        <button type="button" aria-label={t("Close")} onClick={() => ref.current.close()}>
          <X size={18} />
        </button>
      </div>
      <form className="sheetContents" onSubmit={send}>
        {children}
        {error && <p role="alert">{t(error)}</p>}
        <div className="rateActs">
          <button type="button" onClick={() => ref.current.close()}>
            {t("Cancel")}
          </button>
          <button className="primary" disabled={busy}>
            {action}
          </button>
        </div>
      </form>
    </dialog>
  );
}
export const post = (path, key, body = {}, method = "POST") => api(path, { method, key, body });
/** The files of a paper, and a photo or a file for those who may add one. A photo gets its
 *  stamp with day and place, and waits on the phone while there is no network.
 *  @param {any} props */
export function Proofs({ actor, title, photo, entityType, entityId, projectId, kind, canAttach, t, changed = () => {} }) {
  const query = useFiles("record-files?" + new URLSearchParams({ entityType, entityId })),
    [busy, lock] = useState(false),
    [error, fail] = useState(false);
  async function receive(attachment) {
    lock(true);
    fail(false);
    try {
      await uploadFile(actor, attachment, kind, title);
      query.reload();
      changed();
    } catch {
      fail(true);
    }
    lock(false);
  }
  const rows = query.data ?? [];
  return (
    <Card name="files" title={title} icon={FileText} count={rows.length}>
      {!rows.length && <None>{t("No file yet")}</None>}
      <ul className="rateRows">
        {rows.map((f) => (
          <li key={f.id}>
            <span>
              <a href={f.downloadUrl} download={f.name}>
                {f.name}
              </a>
              <small>{f.uploadedBy}</small>
            </span>
          </li>
        ))}
      </ul>
      {canAttach && actor.permissions.includes("core.file.attach") && (
        <div className="rateFoot tdrProofs" aria-busy={busy}>
          {[false, true].map((gallery) => (
            <PhotoField
              key={String(gallery)}
              gallery={gallery}
              language={actor.language}
              label={t(gallery ? "Choose a file" : photo)}
              context={{ projectId, entityType, entityId, purpose: "OTHER" }}
              receive={receive}
            />
          ))}
          {error && <p role="alert">{t("The file is not saved. Try again")}</p>}
        </div>
      )}
    </Card>
  );
}
