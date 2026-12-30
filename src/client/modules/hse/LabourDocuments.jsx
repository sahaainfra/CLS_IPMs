// Our own labour papers of each project: number, end, the day they went to the
// client, and whether the client bill of the project waits for them.
import { useState } from "react";
import { FileCheck2, Lock, Plus } from "lucide-react";
import { labourAsked, labourCovers, labourKinds, labourPath } from "../../../shared/hseWorkers";
import { fullDate } from "../../../shared/longDate";
import { todayIST } from "../../../shared/today";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { EntryForm, FilePick, uploadAll } from "../qa/testParts";
import { Wait } from "./workerParts";
import { hseText } from "./words";
const nameOf = (d, t) => [t(labourKinds[d.kind]), d.cover && t(labourCovers[d.cover])].filter(Boolean).join(" · ");
export default function LabourDocuments({ actor, go, scope }) {
  const t = hseText(actor.language),
    [version, bump] = useState(0),
    [doing, act] = useState(null),
    { data, error } = useServerData(true, labourPath.slice(1), "", { projectId: scope || "all" }, String(version), true),
    close = () => act(null),
    done = () => {
      close();
      bump((n) => n + 1);
    };
  return (
    <div className="sitePage hseLabour">
      <PageHeader
        title={t("Labour documents")}
        parent={t("Safety")}
        glyph={<FileCheck2 />}
        t={t}
        back={() => go("/home", "All", "", scope)}
      />
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        data.projects.map((p) => <Project key={p.projectId} {...{ p, t }} act={(what, d) => act({ what, d, p })} />)
      )}
      {doing?.what === "paper" && <PaperForm {...{ actor, close, done, t }} {...doing} />}
      {doing?.what === "submitted" && <GivenForm {...{ actor, close, done, t }} {...doing} />}
      {doing?.what === "renewal" && (
        <EntryForm
          title={t("Renewal applied") + " · " + nameOf(doing.d, t)}
          {...{ close, done, t }}
          save={(v, send) => send(`hse/labour-documents/${doing.d.id}/renewal`, { version: doing.d.version, on: v.on })}
        >
          <label>
            {t("Applied on")}
            <input name="on" type="date" required max={todayIST()} defaultValue={todayIST()} />
          </label>
        </EntryForm>
      )}
    </div>
  );
}
function Project({ p, act, t }) {
  return (
    <section className="siteCard siteTable" data-project={p.projectId}>
      <DeskSection title={p.project} icon={FileCheck2} count={p.documents.filter((d) => d.id).length}>
        {p.held ? (
          <p className="siteWarn" role="note" data-held={p.missing.length}>
            <Lock size={15} aria-hidden="true" /> {t(p.heldWords)}: {p.missing.map((k) => t(labourKinds[k])).join(", ")}.{" "}
            {t("The client bill waits.")}
          </p>
        ) : (
          <p className="siteNote" data-held="0">
            {t(
              !p.clause.asked
                ? "The contract of this project does not hold the bill for these documents."
                : p.clause.holds
                  ? "The contract asks for these documents, and the client has them. The bill does not wait."
                  : "The contract asks for these documents. The hold of the bill is switched off.",
            )}
          </p>
        )}
        {p.canEdit && (
          <div className="siteButtons">
            <button type="button" onClick={() => act("paper", null)}>
              <Plus size={15} aria-hidden="true" />
              {t("Add document")}
            </button>
          </div>
        )}
        <table>
          <thead>
            <tr>
              {["Document", "Number", "Valid until", "With the client", "Status"].map((h) => (
                <th key={h}>{t(h)}</th>
              ))}
              {p.canEdit && <th>{t("Change")}</th>}
            </tr>
          </thead>
          <tbody>
            {p.documents.map((d) => (
              <tr key={d.id ?? d.kind} data-paper={d.cover ?? d.kind}>
                <th scope="row">
                  {nameOf(d, t)}
                  {d.file && (
                    <small>
                      <a href={d.file.url} target="_blank" rel="noreferrer">
                        {t("Open the file")}
                      </a>
                    </small>
                  )}
                </th>
                <td data-name={t("Number")}>
                  <span>
                    {d.number ?? "—"}
                    {d.authority && <small>{d.authority}</small>}
                  </span>
                </td>
                <td data-name={t("Valid until")}>
                  <span>
                    {d.validTo ? fullDate(d.validTo) : d.id ? t("No end") : "—"}
                    {d.renewalAppliedOn && (
                      <small>
                        {t("Renewal applied")} {fullDate(d.renewalAppliedOn)}
                      </small>
                    )}
                  </span>
                </td>
                <td data-name={t("With the client")}>
                  <span>
                    {d.submittedOn ? fullDate(d.submittedOn) : t("Not submitted")}
                    {d.submittedBy && <small>{d.submittedBy}</small>}
                  </span>
                </td>
                <td data-name={t("Status")}>
                  <span
                    className="siteState"
                    data-tone={["Missing", "Expired"].includes(d.word) ? "bad" : d.word === "Valid" ? "good" : undefined}
                  >
                    {t(d.word)}
                  </span>
                </td>
                {p.canEdit && (
                  <td className="siteButtons">
                    {!d.id ? (
                      <button type="button" onClick={() => act("paper", d)}>
                        {t("Enter")}
                      </button>
                    ) : (
                      <>
                        {!d.submittedOn && (
                          <button type="button" onClick={() => act("submitted", d)}>
                            {t("Mark submitted")}
                          </button>
                        )}
                        {d.alert && !d.renewalAppliedOn && (
                          <button type="button" onClick={() => act("renewal", d)}>
                            {t("Renewal applied")}
                          </button>
                        )}
                        <button type="button" onClick={() => act("paper", d)}>
                          {t("Renew")}
                        </button>
                      </>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </DeskSection>
    </section>
  );
}
const upload = async (actor, files, projectId) =>
  (
    await uploadAll(
      actor,
      files.map((f) => ({ ...f, photo: { ...f.photo, facts: { ...f.photo.facts, projectId, purpose: "OTHER" } } })),
    )
  )[0];
// A new document, or the renewal of the one that is there.
function PaperForm({ actor, d, p, close, done, t }) {
  const [files, change] = useState([]),
    [kind, choose] = useState(d?.kind ?? "LABOUR_LICENCE"),
    [cover, insure] = useState(d?.cover ?? "EMPLOYEES_COMPENSATION"),
    old = p.documents.find((x) => x.id && x.kind === kind && (kind !== "INSURANCE" || x.cover === cover)),
    ends = ["LABOUR_LICENCE", "INSURANCE"].includes(kind);
  return (
    <EntryForm
      title={t(old ? "Renewed document" : "Add document") + " · " + p.projectId}
      {...{ close, done, t }}
      save={async (v, send) =>
        send(labourPath.slice(1), {
          projectId: p.projectId,
          kind,
          cover: kind === "INSURANCE" ? cover : null,
          number: v.number,
          authority: v.authority,
          validTo: v.validTo || null,
          fileId: await upload(actor, files, p.projectId),
          ...(old && { version: old.version }),
        })
      }
    >
      <label>
        {t("Document")}
        <select value={kind} disabled={!!d} onChange={(e) => choose(e.target.value)}>
          {Object.entries(labourKinds).map(([k, label]) => (
            <option key={k} value={k}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      {kind === "INSURANCE" && (
        <label>
          {t("What is insured")}
          <select value={cover} disabled={!!d?.cover} onChange={(e) => insure(e.target.value)}>
            {Object.entries(labourCovers).map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
      )}
      {old && (
        <p>
          {t("The new document replaces this one")}: {old.number}.{" "}
          {labourAsked.includes(kind) && t("It has to go to the client again.")}
        </p>
      )}
      <label>
        {t("Number")}
        <input name="number" required maxLength={80} key={kind + cover} defaultValue={old?.number ?? ""} />
      </label>
      <label>
        {t("Issued by")}
        <input name="authority" required maxLength={200} key={kind + cover} defaultValue={old?.authority ?? ""} />
      </label>
      <label>
        {t(ends ? "Valid until" : "Valid until, empty when it has no end")}
        <input name="validTo" type="date" required={ends} min={todayIST()} />
      </label>
      <FilePick {...{ actor, files, change, t }} projectId={p.projectId} label="Document" many={false} />
    </EntryForm>
  );
}
function GivenForm({ actor, d, p, close, done, t }) {
  const [files, change] = useState([]);
  return (
    <EntryForm
      title={t("Submitted to the client") + " · " + nameOf(d, t)}
      {...{ close, done, t }}
      save={async (v, send) =>
        send(`hse/labour-documents/${d.id}/submitted`, {
          version: d.version,
          on: v.on,
          fileId: await upload(actor, files, p.projectId),
        })
      }
    >
      <label>
        {t("Submitted on")}
        <input name="on" type="date" required max={todayIST()} defaultValue={todayIST()} />
      </label>
      <FilePick {...{ actor, files, change, t }} projectId={p.projectId} label="Receipt of the client" many={false} />
    </EntryForm>
  );
}
