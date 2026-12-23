import { useState } from "react";
import { entryPages, cycles, expenseKinds } from "../../../shared/hrEntries";
import { Status, WorkRow } from "../../platform/workdesk/WorkList";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { hr } from "./index";

const labels = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  RETURNED: "Sent back",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};
const names = {
  feedback: "Feedback",
  kpi: "KPI",
  claim: "Expense claim",
  travel: "Travel request",
  advance: "Advance request",
};
const titles = {
  policy: "Policy name",
  discipline: "Subject",
  grievance: "Subject",
  claim: "Expense type",
  travel: "Destination",
  advance: "Purpose",
  kpi: "KPI name",
};
const days = {
  policy: "Effective from",
  exit: "Last working day",
  discipline: "Incident date",
  grievance: "Incident date",
  feedback: "Meeting date",
  claim: "Expense date",
  travel: "From",
  advance: "Required by",
};
const notes = {
  policy: "Rule",
  exit: "Reason",
  discipline: "Details",
  grievance: "Details",
  feedback: "Feedback",
  kpi: "Measure",
  claim: "Description",
  travel: "Purpose",
};
export const money = (n) =>
  (n / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });
export const displayDate = (day) =>
  new Date(day).toLocaleDateString("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  });
export function state(row, t) {
  const status = [
    "Active",
    "Recorded",
    "APPROVED",
    "Resolved",
    "Cleared",
    "Responded",
  ].includes(row.state)
    ? "Done"
    : ["RETURNED", "REJECTED"].includes(row.state)
      ? "Late"
      : ["SUBMITTED", "Issued", "Open", "Pending"].includes(row.state)
        ? "Waiting"
        : "Progress";
  return { label: t(labels[row.state] || row.state), status };
}
export function EntryForm({
  kind,
  path,
  sites,
  row,
  t,
  save,
  busy,
  done,
  cancel,
}) {
  const [project, choose] = useState(row?.project || sites[0].code);
  const site = sites.find((s) => s.code === project);
  const locked = row?.state === "RETURNED";
  const draft =
    expenseKinds.includes(kind) ||
    ["exit", "discipline", "grievance"].includes(kind);
  function submit(e) {
    e.preventDefault();
    const { amount, ...fields } = Object.fromEntries(
      new FormData(e.currentTarget),
    );
    const [whole, part = ""] = String(amount ?? "").split(".");
    const body = {
      ...fields,
      projectId: project,
      ...(row ? { version: row.version } : {}),
      ...(amount
        ? { amountPaise: Number(whole) * 100 + Number(part.padEnd(2, "0")) }
        : {}),
    };
    save(
      path + (row ? "/" + row.id : ""),
      row ? "PUT" : "POST",
      body,
      ({ id }) => done(id, project),
    );
  }
  return (
    <form className="panel padBox fields entryForm" onSubmit={submit}>
      <label>
        {t("Project")}
        <select
          name="projectId"
          disabled={!!row}
          value={project}
          onChange={(e) => choose(e.target.value)}
        >
          {sites.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {["feedback", "discipline"].includes(kind) && (
        <label>
          {t("Team member")}
          <select
            name="person"
            required
            key={project}
            defaultValue={row?.person || ""}
          >
            <option value="">{t("Select a project employee")}</option>
            {site.people.map((p) => (
              <option value={p.code} key={p.code}>
                {p.name} · {p.code}
              </option>
            ))}
          </select>
        </label>
      )}
      {titles[kind] && (
        <label>
          {t(titles[kind])}
          <input
            required
            name="title"
            maxLength={100}
            readOnly={locked}
            defaultValue={row?.title}
          />
        </label>
      )}
      {kind === "kpi" ? (
        <label>
          {t("Review cycle")}
          <select name="cycle" defaultValue={row?.cycle}>
            {cycles.map((c) => (
              <option key={c} value={c}>
                {t(c)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label>
          {t(days[kind])}
          <input name="day" type="date" required defaultValue={row?.day} />
        </label>
      )}
      {kind === "travel" && (
        <label>
          {t("Until")}
          <input name="until" required type="date" defaultValue={row?.until} />
        </label>
      )}
      {["claim", "advance"].includes(kind) && (
        <label>
          {t("Amount (₹)")}
          <input
            name="amount"
            required
            inputMode="decimal"
            pattern="[0-9]{1,10}([.][0-9]{1,2})?"
            placeholder="0.00"
            readOnly={locked}
            defaultValue={row ? (row.amountPaise / 100).toFixed(2) : ""}
          />
        </label>
      )}
      {notes[kind] && (
        <label className="entryNotes">
          {t(notes[kind])}
          <textarea
            name="details"
            maxLength={
              ["policy", "exit", "discipline", "grievance"].includes(kind)
                ? 1500
                : 200
            }
            required
            rows={2}
            defaultValue={row?.details}
          />
        </label>
      )}
      <div className="chips">
        <button className="primary" disabled={busy}>
          {t(row ? "Save changes" : draft ? "Save draft" : "Save")}
        </button>
        <button type="button" disabled={busy} onClick={cancel}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}
function Record({ row, t, save, busy, refresh, language, edit, editable }) {
  const path = entryPages.find(([k]) => k === row.kind)[1];
  const [history, toggle] = useState(row.state === "RETURNED");
  return (
    <article className="panel padBox entryRecord">
      <div className="heading">
        <small>
          {row.project} · {row.number || t(names[row.kind])}
        </small>
        <Status row={state(row, t)} />
      </div>
      <h2>{row.title}</h2>
      {row.details !== row.title && <p>{row.details}</p>}
      <dl className="facts">
        {row.day && (
          <div>
            <dt>{t(days[row.kind])}</dt>
            <dd>{displayDate(row.day)}</dd>
          </div>
        )}
        {row.until && (
          <div>
            <dt>{t("Until")}</dt>
            <dd>{displayDate(row.until)}</dd>
          </div>
        )}
        {row.cycle && (
          <div>
            <dt>{t("Review cycle")}</dt>
            <dd>{t(row.cycle)}</dd>
          </div>
        )}
        {row.amountPaise != null && (
          <div>
            <dt>{t("Amount (₹)")}</dt>
            <dd>{money(row.amountPaise)}</dd>
          </div>
        )}
      </dl>
      <div className="chips">
        {editable && <button onClick={edit}>{t("Edit")}</button>}
        {editable && row.state === "DRAFT" && (
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              save(
                path + "/" + row.id + "/submit",
                "POST",
                { projectId: row.project, version: row.version },
                refresh,
              )
            }
          >
            {t("Submit for approval")}
          </button>
        )}
        {row.instanceId && (
          <button aria-expanded={history} onClick={() => toggle(!history)}>
            {t(history ? "Close" : "Approval history")}
          </button>
        )}
      </div>
      {row.instanceId && history && (
        <ApprovalProtocol
          docType="HR_EXPENSE"
          docId={row.id}
          language={language}
          onChange={refresh}
        />
      )}
    </article>
  );
}
export function Entries(props) {
  const { data, page, route, t, go, save, busy, refresh } = props;
  const [kind, path] = entryPages[page - 61];
  const [editing, setEdit] = useState(false);
  const sites = data.projects.filter((p) => p.editable);
  const register = kind === "expenses";
  const selected = route.id ? data.rows[0] : null;
  function show(id = "", project = route.project) {
    setEdit(false);
    if (route.id === id && id) refresh();
    else go(hr[page].path, "All", id, project);
  }
  const form =
    sites.length > 0 && (editing || (!register && !selected && kind !== "kpi"));
  const editKind = selected?.kind || kind;
  const editPath =
    register && selected ? entryPages.find(([k]) => k === editKind)[1] : path;
  return (
    <section
      className={
        page === 61 && !selected ? "entryDesk feedbackDesk" : "entryDesk"
      }
    >
      <div className="chips">
        {selected ? (
          <button onClick={() => show()}>{t("Back to register")}</button>
        ) : register && sites.length ? (
          entryPages.slice(3).map(([k, url]) => (
            <button
              key={k}
              className={k === "claim" ? "primary" : ""}
              onClick={() => go("/" + url)}
            >
              {t(hr.find((p) => p.path === "/" + url).label)}
            </button>
          ))
        ) : kind === "kpi" && sites.length > 0 && !editing ? (
          <button className="primary" onClick={() => setEdit(true)}>
            {t("Add KPI")}
          </button>
        ) : null}
      </div>
      {form && (
        <div className="entryEditor">
          <EntryForm
            kind={editKind}
            path={editPath}
            {...{ sites, t, save, busy }}
            row={selected}
            done={show}
            cancel={() =>
              editing ? setEdit(false) : go(hr[page === 61 ? 56 : 63].path)
            }
          />
        </div>
      )}
      {selected && !editing && (
        <Record
          {...props}
          row={selected}
          editable={selected.editable}
          edit={() => {
            setEdit(true);
          }}
        />
      )}
      {!selected && !editing && (
        <>
          {form && <h2>{t("Recent records")}</h2>}
          {!data.rows.length ? (
            <p className="panel padBox">{t("No matching records")}</p>
          ) : (
            <div className="peopleGrid">
              {data.rows.map((r) => (
                <article key={r.id} className="panel">
                  <WorkRow
                    expanded={false}
                    row={{
                      ...state(r, t),
                      title: r.title,
                      meta: [
                        r.project,
                        r.number || r.details,
                        r.amountPaise != null ? money(r.amountPaise) : null,
                      ]
                        .filter(Boolean)
                        .join(" · "),
                      date: r.cycle ? t(r.cycle) : displayDate(r.day),
                    }}
                    onClick={() => show(r.id, r.project)}
                  />
                </article>
              ))}
            </div>
          )}
        </>
      )}
      {kind === "kpi" && !selected && (
        <p className="muted">
          {t("Define the measure and how often it is reviewed.")}
        </p>
      )}
    </section>
  );
}
