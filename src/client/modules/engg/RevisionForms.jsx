import { useState } from "react";
import { disciplines, statusCodes } from "../../../shared/engg";
import { todayIST } from "../../../shared/today";
import { ownerKey } from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { Overlay } from "../../platform/shell/ShellParts";
import { useSend } from "../proc/parts";
import { rev } from "./drawingParts";
// The forms of the Document Controller and the release of the Project Manager.
const text = (form, name) => String(form.get(name) ?? "").trim();
const codesOf = (value) => value.split(/[\s,;]+/).filter(Boolean);
function Form({ heading, close, t, send, busy, error, action, children }) {
  return (
    <Overlay title={heading} close={close} t={t}>
      <form
        className="enggForm"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) send(new FormData(e.currentTarget));
        }}
      >
        {children}
        {error}
        <div className="enggActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t(action)}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
export function NewDrawing({ data, scope, t, close, done }) {
  const { busy, send, error } = useSend("engg/", t),
    projects = data.projects.filter((p) => data.canCreate.includes(p.code)),
    asks = !scope || scope === "all";
  return (
    <Form
      heading="New drawing"
      action="Save"
      {...{ close, t, busy, error }}
      send={(f) => {
        const projectId = asks ? text(f, "project") : scope;
        send(
          "drawings",
          "POST",
          {
            projectId,
            number: text(f, "number"),
            title: text(f, "title"),
            discipline: text(f, "discipline"),
            size: text(f, "size"),
            scale: text(f, "scale"),
            location: text(f, "location"),
            links: [
              ...codesOf(text(f, "wbs")).map((code) => ({ kind: "WBS", code })),
              ...(text(f, "location")
                ? [{ kind: "LOCATION", code: text(f, "location") }]
                : []),
            ],
          },
          (made) => done(made, projectId),
        );
      }}
    >
      {asks && (
        <label>
          {t("Project")}
          <select name="project" required>
            {projects.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {t("Drawing number")}
        <input name="number" required maxLength={60} autoCapitalize="characters" />
      </label>
      <label>
        {t("Title")}
        <input name="title" required maxLength={200} />
      </label>
      <div className="enggPairs">
        <label>
          {t("Discipline")}
          <select name="discipline" required>
            {Object.entries(disciplines).map(([key, name]) => (
              <option key={key} value={key}>
                {t(name)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Location")}
          <input name="location" maxLength={200} />
        </label>
        <label>
          {t("Sheet size")}
          <input name="size" maxLength={20} />
        </label>
        <label>
          {t("Scale")}
          <input name="scale" maxLength={40} />
        </label>
      </div>
      <label>
        {t("WBS codes, with a comma between them")}
        <input name="wbs" maxLength={400} />
      </label>
    </Form>
  );
}
// The file goes up first. The new revision then takes it with it.
export function NewRevision({ d, actor, t, close, done }) {
  const { busy, send, error } = useSend("engg/", t),
    [sending, lock] = useState(false),
    [failed, fail] = useState("");
  return (
    <Form
      heading="New revision"
      action="Save"
      {...{ close, t }}
      busy={busy || sending}
      error={error || (failed && <p role="alert">{t(failed)}</p>)}
      send={async (f) => {
        lock(true);
        fail("");
        try {
          const file = f.get("file"),
            fileId = file?.size ? await upload(file, d.projectId, actor) : undefined;
          await send(
            "revisions",
            "POST",
            {
              drawingId: d.id,
              revision: text(f, "revision"),
              statusCode: text(f, "status"),
              receivedOn: text(f, "receivedOn"),
              note: text(f, "note"),
              fileId,
            },
            done,
          );
        } catch {
          fail("The file could not be sent. Try again");
        } finally {
          lock(false);
        }
      }}
    >
      <b>{d.number}</b>
      <div className="enggPairs">
        <label>
          {t("Revision")}
          <input name="revision" required maxLength={10} autoCapitalize="characters" />
        </label>
        <label>
          {t("Status")}
          <select name="status" required defaultValue="IFR">
            {Object.entries(statusCodes)
              .filter(([key]) => key !== "IFC")
              .map(([key, name]) => (
                <option key={key} value={key}>
                  {key} · {t(name)}
                </option>
              ))}
          </select>
        </label>
      </div>
      <label>
        {t("Received on")}
        <input type="date" name="receivedOn" max={todayIST()} defaultValue={todayIST()} />
      </label>
      <FileField t={t} />
      <label>
        {t("Note")}
        <textarea name="note" rows={2} maxLength={500} />
      </label>
    </Form>
  );
}
const FileField = ({ t, required = false }) => (
  <label>
    {t("File of the drawing")}
    <input
      type="file"
      name="file"
      required={required}
      accept="application/pdf,image/jpeg,image/png,image/webp"
    />
  </label>
);
const upload = async (file, projectId, actor) =>
  (
    await sendFile({
      file,
      owner: ownerKey(actor),
      key: crypto.randomUUID(),
      facts: { projectId, purpose: "OTHER" },
    })
  ).id;
export function AddFile({ d, r, actor, t, close, done }) {
  const { busy, send, error } = useSend("engg/", t),
    [sending, lock] = useState(false),
    [failed, fail] = useState("");
  return (
    <Form
      heading="Add the file"
      action="Save"
      {...{ close, t }}
      busy={busy || sending}
      error={error || (failed && <p role="alert">{t(failed)}</p>)}
      send={async (f) => {
        lock(true);
        fail("");
        try {
          const fileId = await upload(f.get("file"), d.projectId, actor);
          await send("revisions/" + r.id + "/file", "POST", { fileId }, done);
        } catch {
          fail("The file could not be sent. Try again");
        } finally {
          lock(false);
        }
      }}
    >
      <b>
        {d.number} · {rev(r.revision)}
      </b>
      <FileField t={t} required />
    </Form>
  );
}
// Who works from the drawing from now on, and what it replaces.
export function Release({ d, r, t, close, done }) {
  const { busy, send, error } = useSend("engg/", t),
    [scope, choose] = useState("PROJECT"),
    old = d.revisions.filter(
      (x) =>
        x.id !== r.id &&
        x.usable &&
        d.revisions.indexOf(x) > d.revisions.indexOf(r),
    );
  return (
    <Form
      heading="Release to site"
      action="Release"
      {...{ close, t, busy, error }}
      send={(f) =>
        send(
          "revisions/" + r.id + "/release",
          "POST",
          {
            scope,
            wbsCodes:
              scope === "WBS"
                ? [...new Set([...f.getAll("code").map(String), ...codesOf(text(f, "more"))])]
                : [],
            note: text(f, "note"),
          },
          done,
        )
      }
    >
      <b>
        {d.number} · {rev(r.revision)}
      </b>
      <fieldset className="enggChoice">
        <legend>{t("Who gets it")}</legend>
        {[
          ["PROJECT", "The whole project"],
          ["WBS", "Only some WBS codes"],
        ].map(([key, name]) => (
          <label key={key}>
            <input
              type="radio"
              name="scope"
              value={key}
              checked={scope === key}
              onChange={() => choose(key)}
            />
            <span>{t(name)}</span>
          </label>
        ))}
      </fieldset>
      {scope === "WBS" && (
        <>
          <fieldset className="enggChoice">
            <legend>{t("WBS codes")}</legend>
            {d.wbs.map((w) => (
              <label key={w.code}>
                <input type="checkbox" name="code" value={w.code} />
                <span>
                  <b>{w.code}</b> {w.name}
                </span>
              </label>
            ))}
          </fieldset>
          <label>
            {t("Other WBS codes, with a comma between them")}
            <input name="more" maxLength={400} />
          </label>
        </>
      )}
      <label>
        {t("Note")}
        <textarea name="note" rows={2} maxLength={500} />
      </label>
      {old.length > 0 && (
        <p>
          {t("{revision} is superseded at once, and its holders get a copy of the new one.", {
            revision: old.map((x) => rev(x.revision)).join(", "),
          })}
        </p>
      )}
    </Form>
  );
}
// One element on each line: code, name, WBS code.
export function AddElements({ d, r, from, t, close, done }) {
  const { busy, send, error } = useSend("engg/", t),
    post = (body) => send("revisions/" + r.id + "/elements", "POST", body, done);
  return (
    <Form
      heading="Add elements"
      action="Save"
      {...{ close, t, busy, error }}
      send={(f) =>
        post({
          elements: text(f, "list")
            .split("\n")
            .map((line) => line.split(",").map((x) => x.trim()))
            .filter(([code]) => code)
            .map(([code, name, wbsCode]) => ({
              code,
              name: name || code,
              wbsCode: wbsCode || null,
            })),
        })
      }
    >
      <b>
        {d.number} · {rev(r.revision)}
      </b>
      {from && (
        <button type="button" disabled={busy} onClick={() => post({ from: from.revisionId })}>
          {t("The same elements as {revision}", { revision: rev(from.revision) })}
        </button>
      )}
      <label>
        {t("One element on each line: code, name, WBS code")}
        <textarea name="list" rows={6} required maxLength={20000} />
      </label>
    </Form>
  );
}
