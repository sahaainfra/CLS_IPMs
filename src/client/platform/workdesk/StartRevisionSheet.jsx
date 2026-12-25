import { accepted, validFile } from "../forms/capture";
import { words as fileWords } from "../../modules/files/labels";
import { useState, useRef } from "react";
import { Plus, X } from "lucide-react";
import { words } from "../../modules/revisions/labels";
import { useRevisionRead } from "../../modules/revisions/api";
import "./revisions.css";
export function StartRevisionSheet({
  entityType,
  entityKey,
  language = "en",
  onStart,
  onCreated = undefined,
  attachmentsEnabled = true,
  // The word of the button, and whether a paper can be added at all.
  label = undefined,
  attachment = true,
}) {
  const t = words(language),
    dialog = useRef(null),
    request = useRef(null);
  const [reasonType, select] = useState(""),
    [reason, edit] = useState(""),
    [file, attach] = useState(null),
    [busy, setBusy] = useState(false),
    [failure, fail] = useState("");
  const { data, error, reload } = useRevisionRead(
    "revision-reasons?entityType=" + encodeURIComponent(entityType),
  );
  const valid =
    (!file || validFile(file)) &&
    reasonType &&
    Array.from(reason.trim()).length >= 10;
  async function start(e) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    fail("");
    const payload = {
      entityType,
      entityKey,
      reasonType,
      reason: reason.trim(),
      attachment: file,
    };
    const fingerprint = JSON.stringify([
      entityType,
      entityKey,
      reasonType,
      reason,
      file?.name,
      file?.lastModified,
    ]);
    if (request.current?.fingerprint !== fingerprint)
      request.current = { fingerprint, key: crypto.randomUUID() };
    try {
      const result = await onStart(payload, request.current.key);
      dialog.current.close();
      select("");
      edit("");
      attach(null);
      request.current = null;
      onCreated?.(result);
    } catch (err) {
      fail(err.status === 409 ? "conflict" : "failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="primary" onClick={() => dialog.current.showModal()}>
        <Plus size={18} />
        {label ?? t("startRevision")}
      </button>
      <dialog
        className="revSheet"
        ref={dialog}
        aria-label={t("startRevision")}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <form onSubmit={start}>
          <div className="heading">
            <h2>{t("startRevision")}</h2>
            <button
              type="button"
              disabled={busy}
              aria-label={t("cancel")}
              onClick={() => dialog.current.close()}
            >
              <X size={18} />
            </button>
          </div>
          {error ? (
            <button type="button" onClick={reload}>
              {t("retry")}
            </button>
          ) : (
            <label>
              {t("reasonType")}
              <select
                required
                value={reasonType}
                onChange={(e) => select(e.target.value)}
              >
                <option value="">{t("choose")}</option>
                {data?.map((r) => (
                  <option key={r.code} value={r.code}>
                    {language === "te" ? t(r.code) : r.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t("reason")}
            <textarea
              required
              maxLength={2000}
              value={reason}
              placeholder={t("hint")}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          {attachment && (
            <label>
              {t("attachment")} · {t("optional")}
              <input
                type="file"
                accept={accepted}
                disabled={!attachmentsEnabled}
                onChange={(e) => attach(e.target.files[0] ?? null)}
              />
            </label>
          )}
          {file && !validFile(file) && (
            <p role="alert">{fileWords(language)("invalid")}</p>
          )}
          {attachment && !attachmentsEnabled && <p>{t("unavailable")}</p>}
          {failure && <p role="alert">{t(failure)}</p>}
          <button className="primary" disabled={!valid || busy}>
            {t("start")}
          </button>
        </form>
      </dialog>
    </>
  );
}
