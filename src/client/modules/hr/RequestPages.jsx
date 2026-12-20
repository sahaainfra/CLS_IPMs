import { useState } from "react";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { Status, WorkRow } from "../../platform/workdesk/WorkList";
import { hr } from "./index";
import { number } from "./StaffPages";

const kinds = { 26: "regularisation", 27: "overtime", 30: "leave" };
const paths = { regularisation: 26, overtime: 27, leave: 30 };
function summary(r, t) {
  const meta =
    r.kind === "leave"
      ? r.leaveType + " · " + r.start + " – " + r.end
      : r.start +
        " · " +
        (r.kind === "regularisation"
          ? r.arrival + " – " + r.departure
          : number(r.hoursMilli / 1000) + " " + t("hours"));
  return {
    title: r.name,
    meta,
    permission: r.project + " · " + r.number,
    date: t(hr[paths[r.kind]].label),
    label: t(
      r.state === "SUBMITTED" && r.reviewer
        ? r.reviewer === "PM"
          ? "Manager review"
          : "HR review"
        : r.state[0] + r.state.slice(1).toLowerCase(),
    ),
    status:
      r.state === "APPROVED"
        ? "Done"
        : r.state === "REJECTED"
          ? "Late"
          : r.state === "DRAFT"
            ? "In progress"
            : "Waiting",
  };
}
function Editor({ data, page, save, busy, go, t, refresh, cancel }) {
  const r = data.item;
  const sites = data.projects.filter((p) =>
    r ? p.code === r.project : p.create,
  );
  const [projectId, select] = useState(sites[0].code);
  const [code, pick] = useState(r?.person || "");
  const employee = data.employees.find(
    (e) => e.project === projectId && e.code === code,
  );
  const [error, setError] = useState("");
  const kind = kinds[page];
  function submit(e) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    if (page === 30 && values.end < values.start)
      return setError("End date must be on or after the start date.");
    if (page === 26 && values.arrival === values.departure)
      return setError("Times must differ");
    const body = {
      ...values,
      projectId,
      version: r?.version,
      ...(page === 27
        ? { hoursMilli: Math.round(Number(values.hours) * 1000) }
        : {}),
    };
    save(kind + (r ? "/" + r.id : ""), r ? "PUT" : "POST", body, (result) =>
      r ? refresh() : go(hr[page].path, "All", result.id, projectId),
    );
  }
  return (
    <form className="fields panel padBox requestForm" onSubmit={submit}>
      <label>
        {t("Project")}
        <select
          value={projectId}
          disabled={!!r}
          onChange={(e) => {
            select(e.target.value);
            pick("");
          }}
        >
          {sites.map((p) => (
            <option key={p.code}>{p.code}</option>
          ))}
        </select>
      </label>
      <label>
        {t("Employee")}
        <select
          key={projectId}
          name="person"
          onChange={(e) => pick(e.target.value)}
          defaultValue={r?.person || ""}
          required
        >
          <option value="">{t("Choose employee")}</option>
          {data.employees
            .filter((p) => p.project === projectId)
            .map((p) => (
              <option key={p.code} value={p.code}>
                {p.code} · {p.name.split(" · ")[0]}
              </option>
            ))}
        </select>
      </label>
      {page === 30 && employee?.choices?.length > 0 && (
        <fieldset key={projectId + code}>
          <legend>
            {t("What will move")} · {employee.moves.length}
          </legend>
          <label>
            {t("Leave cover")}
            <select
              name="cover"
              required={!!employee.moves.length}
              defaultValue={r?.cover?.substitute || ""}
            >
              <option value="">—</option>
              {employee.choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.designation}
                </option>
              ))}
            </select>
          </label>
          {employee.moves.map((m) => (
            <label key={m.id}>
              {m.title} · {t("Handover note")}
              {employee.handover && (
                <textarea
                  name={"note-" + m.id}
                  defaultValue={JSON.parse(r?.cover?.notes || "{}")[m.id] || ""}
                />
              )}
            </label>
          ))}
        </fieldset>
      )}
      {page === 30 && (
        <label>
          {t("Leave type")}
          <input
            name="leaveType"
            defaultValue={r?.leaveType}
            maxLength={60}
            required
          />
        </label>
      )}
      <label>
        {t(
          page === 30 ? "From" : page === 26 ? "Attendance date" : "Work date",
        )}
        <input type="date" name="start" defaultValue={r?.start} required />
      </label>
      {page === 30 && (
        <label>
          {t("Until")}
          <input type="date" name="end" defaultValue={r?.end} required />
        </label>
      )}
      {page === 26 && (
        <div className="timePair">
          {["arrival", "departure"].map((key, i) => (
            <label key={key}>
              {t(i ? "Corrected out" : "Corrected in")}
              <input type="time" name={key} defaultValue={r?.[key]} required />
            </label>
          ))}
        </div>
      )}
      {page === 27 && (
        <label>
          {t("Hours")}
          <input
            type="number"
            inputMode="decimal"
            name="hours"
            min="0.001"
            step="0.001"
            max="24"
            defaultValue={r ? r.hoursMilli / 1000 : ""}
            required
          />
        </label>
      )}
      <label>
        {t("Reason")}
        <input
          name="reason"
          defaultValue={r?.reason}
          required
          maxLength={200}
        />
      </label>
      {error && <p role="alert">{t(error)}</p>}
      <div className="chips">
        <button className="primary" disabled={busy}>
          {t("Save draft")}
        </button>
        <button type="button" onClick={cancel}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}
function Periods({ data, change, t, save, busy, refresh }) {
  const [confirm, set] = useState("");
  return (
    <section className="periodDesk">
      <label>
        {t("Month")}{" "}
        <input
          type="month"
          value={data.month}
          onChange={(e) => change({ month: e.target.value })}
        />
      </label>
      <div className="peopleGrid">
        {data.rows.map((p) => (
          <article key={p.code} className="panel padBox">
            <div className="chips">
              <strong>{p.code}</strong>
              <Status
                row={{
                  status: p.locked ? "Done" : "Waiting",
                  label: t(p.locked ? "Locked" : "Open"),
                }}
              />
            </div>
            <h2>{p.name}</h2>
            <dl className="facts">
              {[
                ["Attendance marks", p.marks],
                ["Missing out punch", p.missing],
                ["Pending requests", p.pending],
              ].map(([name, n]) => (
                <div key={name}>
                  <dt>{t(name)}</dt>
                  <dd>{number(n)}</dd>
                </div>
              ))}
            </dl>
            {!p.locked && !p.canLock ? (
              <p>
                {t(
                  p.marks
                    ? "Resolve missing punches and pending requests first."
                    : "No attendance recorded",
                )}
              </p>
            ) : (
              p.create &&
              (confirm === p.code ? (
                <>
                  <p>
                    {t(p.locked ? "Allow changes for" : "Prevent changes for")}{" "}
                    {p.code} · {data.month}?
                  </p>
                  <div className="chips">
                    <button
                      disabled={busy}
                      className="primary"
                      onClick={() =>
                        save(
                          "periods",
                          "POST",
                          {
                            projectId: p.code,
                            month: data.month,
                            version: p.version,
                            locked: !p.locked,
                          },
                          refresh,
                        )
                      }
                    >
                      {t("Confirm")}
                    </button>
                    <button onClick={() => set("")}>{t("Cancel")}</button>
                  </div>
                </>
              ) : (
                <button onClick={() => set(p.code)}>
                  {t(p.locked ? "Reopen period" : "Lock period")}
                </button>
              ))
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
export function RequestPages(props) {
  const { page, data, go, t, save, busy, refresh, language } = props;
  const [editing, edit] = useState(false);
  if (page === 29) return <Periods {...props} />;
  const r = data.item;
  const back = () => go(hr[page].path);
  if (r) {
    if (editing && r.editable)
      return <Editor {...props} cancel={() => edit(false)} />;
    const row = summary(r, t);
    return (
      <section className="panel padBox requestRecord">
        <div className="chips">
          <strong>{row.permission}</strong>
          <Status row={row} />
        </div>
        <h2>
          {r.name} · {r.person}
        </h2>
        <p>{row.meta}</p>
        <p>{r.reason}</p>
        {r.editable && data.checklist?.length > 0 && (
          <p>
            {t("Checklist")} · {data.checklist.map((c) => c.item).join(", ")}
          </p>
        )}
        {r.cover && (
          <p>
            {t("Leave cover")} · {r.cover.state}
          </p>
        )}
        <div className="chips">
          {r.editable && (
            <>
              <button onClick={() => edit(true)}>{t("Edit")}</button>
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  save(
                    r.kind + "/" + r.id + "/submit",
                    "POST",
                    { projectId: r.project, version: r.version },
                    refresh,
                  )
                }
              >
                {t("Submit for approval")}
              </button>
            </>
          )}
          <button onClick={back}>{t("Back to register")}</button>
        </div>
        {r.instanceId && (
          <ApprovalProtocol
            docType={r.docType}
            docId={r.docId}
            language={language}
            onChange={refresh}
          />
        )}
      </section>
    );
  }
  const entry = page !== 28 && data.projects.some((p) => p.create);
  return (
    <div className={entry ? "hrGrid punchDesk" : "requestDesk"}>
      {entry && (
        <Editor {...props} cancel={() => go(hr[page === 30 ? 31 : 28].path)} />
      )}
      <section className="requestRows">
        <h2>
          {t(page === 28 ? "Requests" : "Recent requests")} ·{" "}
          {number(data.total)}
        </h2>
        {!data.total && <p>{t("No matching records")}</p>}
        <div className="peopleGrid recruitList">
          {data.rows.map((item) => (
            <article className="panel" key={item.id}>
              <WorkRow
                row={summary(item, t)}
                onClick={() =>
                  go(hr[paths[item.kind]].path, "All", item.id, item.project)
                }
              />
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
