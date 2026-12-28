import { PageHeader } from "./PageHeader";
import { useState } from "react";
import { uploadFile, request, useFiles } from "../files/upload";
import { PhotoField } from "../forms/capture";
import { RecordFiles, Grid } from "./RecordFiles";
import { ownerKey } from "../device/syncQueue";
import { todayIST } from "../../../shared/today.js";

export function RecordChoice({ records, value, change, t }) {
  return (
    <label>
      {t("Record")}
      <select value={value} onChange={(e) => change(e.target.value)}>
        <option value="">{t("Choose a record")}</option>
        {records.map((r) => (
          <option key={r.entityId} value={r.entityId}>
            {r.projectId} · {r.entityId} · {r.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function SaveCapture({ actor, image, record, projectId, done, t }) {
  const [busy, setBusy] = useState(false),
    [error, report] = useState(false);
  async function save() {
    setBusy(true);
    report(false);
    try {
      const { entityId, entityType, purpose = "OTHER" } = record ?? {};
      const blob = await (await fetch(image.photo)).blob();
      const file = new File(
        [blob],
        purpose + "-" + todayIST(image.facts.taken_at) + ".jpg",
        { type: "image/jpeg" },
      );
      const result = await uploadFile(actor, {
        file,
        facts: { ...image.facts, projectId, entityId, entityType, purpose },
      });
      done(result.queued);
    } catch {
      report(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="primary" disabled={busy || !projectId} onClick={save}>
        {t(record ? "Save photo" : "Save to link later")}
      </button>
      {error && (
        <p role="alert">
          {t("Unable to save. Check project access and storage.")}
        </p>
      )}
    </>
  );
}
export function CaptureRecord({
  actor,
  records,
  target,
  id,
  image,
  setImage,
  t,
}) {
  const [selected, select] = useState(
    id || (records.length === 1 ? records[0].entityId : ""),
  );
  const [status, message] = useState("");
  const record = records.find((r) => r.entityId === selected);
  return (
    <section className="proofs panel padBox">
      <PageHeader title={t(target.labelKey)} />
      <p className="muted">{t(target.hintKey)}</p>
      <RecordChoice
        {...{ records, t }}
        value={record?.entityId || ""}
        change={(value) => {
          select(value);
          message("");
        }}
      />
      {image ? (
        <>
          <img src={image.photo} className="thumb" alt={t("Attached photo")} />
          <span>{image.stamp}</span>
          {record && (
            <SaveCapture
              {...{ actor, image, record, t }}
              projectId={record.projectId}
              done={(queued) => {
                setImage(null);
                message(queued ? "Waiting to upload" : "Photo saved");
              }}
            />
          )}
        </>
      ) : (
        <div className="proofTools">
          <PhotoField
            label={t("Take photo")}
            receive={setImage}
            language={actor.language}
          />
          <PhotoField
            gallery
            label={t("From gallery")}
            receive={setImage}
            language={actor.language}
          />
        </div>
      )}
      {status && <p role="status">{t(status)}</p>}
      {record && (
        <RecordFiles
          key={record.entityId}
          actor={actor}
          language={actor.language}
          {...record}
          canAttach={false}
        />
      )}
    </section>
  );
}
export function LinkPhoto({ file, records, actor, t, reload }) {
  const [id, select] = useState(""),
    [busy, set] = useState(false),
    [error, report] = useState(false);
  const options = records.filter((r) => r.projectId === file.meta.project_id);
  const record = options.find((r) => r.entityId === id);
  if (file.meta.entity_id || !options.length || !file.mime.startsWith("image/"))
    return null;
  async function link() {
    set(true);
    try {
      const { entityType, entityId, purpose } = record;
      await request(
        "record-files",
        "POST",
        { fileId: file.id, entityType, entityId, purpose, kind: "PROOF" },
        crypto.randomUUID(),
        ownerKey(actor),
      );
      reload();
      window.dispatchEvent(new Event("cls-files-synced"));
    } catch {
      report(true);
      set(false);
    }
  }
  return (
    <section className="panel padBox proofs">
      <RecordChoice records={options} value={id} change={select} t={t} />
      <button disabled={!record || busy} onClick={link}>
        {t("Link photo")}
      </button>
      {error && <p role="alert">{t("Unable to link photo")}</p>}
    </section>
  );
}

export function PhotoDetail({ id, language, actor, records, t }) {
  const query = useFiles("files/" + encodeURIComponent(id));
  return (
    <>
      {query.data && (
        <LinkPhoto
          file={query.data}
          {...{ actor, records, t }}
          reload={query.reload}
        />
      )}
      <Grid
        language={language}
        query={{ ...query, data: query.data ? [query.data] : null }}
      />
    </>
  );
}
