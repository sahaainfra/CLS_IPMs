import { useState } from "react";
import { casePages } from "../../../shared/hrCases";
import { EntryForm, state, money, displayDate } from "./Entries";
import { WorkRow, Status } from "../../platform/workdesk/WorkList";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { hr } from "./index";

const buttons = {
  submit: "Submit",
  issue: "Issue notice",
  complete: "Complete clearance",
  resolve: "Resolve grievance",
  respond: "Send response",
};
const notes = {
  complete: "Handover and returned items",
  resolve: "Resolution",
  respond: "Your response",
};
function CaseRecord({ row, t, path, save, refresh, busy, language, edit }) {
  const action = row.action;
  const protocol = row.flow ? "HR_EXIT" : row.number ? "HR_EXPENSE" : null;
  function send(e) {
    e.preventDefault();
    const response = new FormData(e.currentTarget).get("response");
    save(
      path + "/" + row.id + "/" + action,
      "POST",
      { projectId: row.project, version: row.version, response },
      refresh,
    );
  }
  return (
    <article className="panel padBox entryRecord">
      <div className="heading">
        <small>
          {[row.project, row.number, row.name !== row.title && row.name]
            .filter(Boolean)
            .join(" · ")}
        </small>
        <Status row={state(row, t)} />
      </div>
      <h2>{row.title}</h2>
      <p>
        {row.kind === "exit" && t("Last working day") + " · "}
        {displayDate(row.day)}
      </p>
      {row.amountPaise != null && <strong>{money(row.amountPaise)}</strong>}
      <p className="caseText">{row.details}</p>
      {row.response && (
        <>
          <strong>
            {t(
              row.kind === "grievance"
                ? "Resolution"
                : row.kind === "exit"
                  ? "Handover and returned items"
                  : "Response",
            )}
          </strong>
          <p className="caseText">{row.response}</p>
        </>
      )}
      {row.editable && (
        <button disabled={busy} onClick={edit}>
          {t("Edit")}
        </button>
      )}
      {action && (
        <form className="fields entryForm" onSubmit={send}>
          {notes[action] && (
            <label className="entryNotes">
              {t(notes[action])}
              <textarea name="response" rows={3} maxLength={1500} required />
            </label>
          )}
          <div className="chips">
            <button className="primary" disabled={busy}>
              {t(
                action === "submit" && row.kind === "exit"
                  ? "Submit for approval"
                  : buttons[action],
              )}
            </button>
          </div>
        </form>
      )}
      {protocol && (
        <ApprovalProtocol
          docType={protocol}
          docId={row.id}
          language={language}
          onChange={refresh}
        />
      )}
    </article>
  );
}
export function Cases(props) {
  const { page, data, route, go, t, save, refresh, busy } = props;
  const [kind, path] = casePages[page - 67];
  const [editing, setEditing] = useState(false);
  const sites = data.projects.filter((p) => p.editable);
  const [choice, choose] = useState("");
  const recordPage = page === 72 || page === 76;
  const selected =
    route.id || recordPage
      ? (data.rows.find((r) => r.id === choice) ?? data.rows[0])
      : null;
  const auto = ["exit", "grievance"].includes(kind);
  const form = sites.length > 0 && (editing || (!selected && auto));
  function show(id = "", project = route.project) {
    setEditing(false);
    if (id && id === route.id) refresh();
    else go(hr[page].path, "All", id, project);
  }
  function open(row) {
    const target =
      page === 71 ? 72 : page === 74 ? (row.state === "Draft" ? 75 : 76) : page;
    if (target === page) show(row.id, row.project);
    else go(hr[target].path, "All", row.id, row.project);
  }
  function back() {
    if (page === 72 || page === 76)
      go(hr[page === 72 ? 71 : 74].path, "All", "", route.project);
    else show();
  }
  return (
    <section className="entryDesk">
      {recordPage && !route.id && selected && (
        <label className="casePicker">
          {t("Choose record")}
          <select value={selected.id} onChange={(e) => choose(e.target.value)}>
            {data.rows.map((r) => (
              <option key={r.id} value={r.id}>
                {r.project} · {r.title} · {displayDate(r.day)}
              </option>
            ))}
          </select>
        </label>
      )}
      {selected && !editing ? (
        <div className="chips">
          <button onClick={back}>{t("Back to register")}</button>
        </div>
      ) : !form && sites.length > 0 ? (
        <div className="chips">
          <button className="primary" onClick={() => setEditing(true)}>
            {t(kind === "policy" ? "Add policy" : "New disciplinary case")}
          </button>
        </div>
      ) : null}
      {form && (
        <EntryForm
          kind={kind}
          sites={sites}
          path={path}
          t={t}
          save={save}
          busy={busy}
          row={selected}
          done={show}
          cancel={() =>
            editing ? setEditing(false) : go(hr[page === 75 ? 74 : 44].path)
          }
        />
      )}
      {selected && !editing && (
        <CaseRecord
          key={selected.id}
          {...props}
          path={path}
          row={selected}
          edit={() => setEditing(true)}
        />
      )}
      {!selected && !editing && (
        <>
          {auto && <h2>{t("Recent records")}</h2>}
          {kind === "analysis" && (
            <p>{t("Submitted claims by type and status")}</p>
          )}
          {kind === "clearance" && (
            <p>{t("Confirm your handover and return of company property.")}</p>
          )}
          {!data.rows.length ? (
            <p className="panel padBox">{t("No matching records")}</p>
          ) : (
            <div className="peopleGrid">
              {data.rows.map((r) =>
                kind === "analysis" ? (
                  <article
                    key={JSON.stringify([r.project, r.title, r.state])}
                    className="panel padBox"
                  >
                    <div className="heading">
                      <small>{r.project}</small>
                      <Status row={state(r, t)} />
                    </div>
                    <h2>{r.title}</h2>
                    <strong>{money(r.amountPaise)}</strong>
                    <p>
                      {t("Claims")} · {r.count.toLocaleString("en-IN")}
                    </p>
                  </article>
                ) : (
                  <article key={r.id} className="panel">
                    <WorkRow
                      expanded={false}
                      row={{
                        ...state(r, t),
                        title:
                          kind === "clearance"
                            ? t("Handover and returned items")
                            : r.title,
                        meta: [
                          r.project,
                          r.number,
                          (kind === "clearance" || r.title !== r.name) &&
                            r.name,
                          r.amountPaise != null && money(r.amountPaise),
                          kind === "policy" && r.details,
                        ]
                          .filter(Boolean)
                          .join(" · "),
                        date: displayDate(r.day),
                      }}
                      onClick={() => open(r)}
                    />
                  </article>
                ),
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
