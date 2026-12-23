import { useState } from "react";
import { createPortal } from "react-dom";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { Status } from "../../platform/workdesk/WorkList";
import { developmentPages, pathFor } from "../../../shared/hrDevelopment";
import { hr } from "./index";

const edits = {
  profile: ["New request", "Profile field", "Reason"],
  letters: ["New request", "Letter type", "Purpose", "Needed by"],
  session: ["Schedule session", "Course", "Venue", "Session date"],
  certificates: ["Add certificate", "Certificate", "", "Expiry date"],
  course: ["New course", "Course", "Requirements"],
  goal: ["New goal", "Goal", "Measure", "Due date"],
  appraisal: ["New appraisal", "Review period", "Review notes"],
};
const format = (n) => n.toLocaleString("en-IN", { maximumFractionDigits: 3 });
const label = (s) =>
  s === s.toUpperCase() ? s[0] + s.slice(1).toLowerCase() : s;
function Editor({ kind, mode, row, projects, t, close, save, busy, finish }) {
  const [project, setProject] = useState(row?.project || projects[0].code);
  const site = projects.find((p) => p.code === project);
  const [action, title, details, day] = edits[kind];
  const [outcome, setOutcome] = useState("Booked");
  const attendance = mode === "attendance",
    progress = mode === "progress";
  const basic = !attendance && !progress;
  function submit(e) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    const body = {
      ...fields,
      projectId: project,
      version: row?.version,
      ...(kind === "course" ? { mandatory: fields.mandatory === "yes" } : {}),
      ...(kind === "goal"
        ? {
            achievedMilli: Math.round(Number(fields.achieved) * 1000),
            ...(!progress
              ? { targetMilli: Math.round(Number(fields.target) * 1000) }
              : {}),
          }
        : {}),
    };
    const url =
      pathFor(kind) + (row ? "/" + row.id : "") + (basic ? "" : "/" + mode);
    save(url, row ? "PUT" : "POST", body, (result) =>
      finish(result.id, project),
    );
  }
  return (
    <form className="panel padBox fields developmentForm" onSubmit={submit}>
      <h2>
        {t(
          attendance
            ? "Record attendance"
            : progress
              ? "Update progress"
              : row
                ? "Edit"
                : action,
        )}
      </h2>
      <label>
        {t("Project")}
        <select
          value={project}
          disabled={!!row}
          onChange={(e) => setProject(e.target.value)}
          name="projectId"
        >
          {projects.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {["profile", "letters"].includes(kind) && (
        <p>
          {site.employee} · {site.person}
        </p>
      )}
      {(attendance ||
        (basic && ["certificates", "goal", "appraisal"].includes(kind))) && (
        <label>
          {t("Employee")}
          <select
            key={project}
            required
            name="person"
            defaultValue={row?.person || ""}
          >
            <option value="">{t("Select employee")}</option>
            {site.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.id}
              </option>
            ))}
          </select>
        </label>
      )}
      {basic && (
        <>
          {kind === "session" ? (
            <label>
              {t(title)}
              <select
                key={project}
                required
                name="course"
                defaultValue={row?.course || ""}
              >
                <option value="">{t("Select approved course")}</option>
                {site.courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              {t(title)}
              <input
                required
                name="title"
                readOnly={!!row?.canRevise}
                maxLength={80}
                defaultValue={row?.title}
              />
            </label>
          )}
          {kind === "profile" && (
            <label>
              {t("Requested value")}
              <input
                required
                maxLength={200}
                name="value"
                defaultValue={row?.value}
              />
            </label>
          )}
          {details && (
            <label>
              {t(details)}
              <input
                required
                name="details"
                maxLength={200}
                defaultValue={row?.details}
              />
            </label>
          )}
          {day && (
            <label>
              {t(day)}
              <input required type="date" name="day" defaultValue={row?.day} />
            </label>
          )}
          {kind === "course" && (
            <label>
              {t("Requirement")}
              <select
                name="mandatory"
                defaultValue={row?.mandatory ? "yes" : "no"}
              >
                <option value="no">{t("Optional")}</option>
                <option value="yes">{t("Mandatory")}</option>
              </select>
            </label>
          )}
          {kind === "goal" && (
            <label>
              {t("Target")}
              <input
                required
                name="target"
                type="number"
                min="0.001"
                step="0.001"
                defaultValue={row ? row.targetMilli / 1000 : ""}
              />
            </label>
          )}
        </>
      )}
      {kind === "goal" && (
        <label>
          {t("Achieved")}
          <input
            required
            type="number"
            step="0.001"
            min="0"
            name="achieved"
            defaultValue={row ? row.achievedMilli / 1000 : 0}
          />
        </label>
      )}
      {attendance && (
        <>
          <label>
            {t("Outcome")}
            <select
              name="outcome"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
            >
              {["Booked", "Completed", "Absent"].map((v) => (
                <option value={v} key={v}>
                  {t(v)}
                </option>
              ))}
            </select>
          </label>
          {outcome === "Completed" && (
            <label>
              {t("Skill level")}
              <select name="skill">
                {["Basic", "Intermediate", "Advanced"].map((v) => (
                  <option value={v} key={v}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      <div className="chips">
        <button className="primary" disabled={busy}>
          {t(
            basic && !["session", "certificates"].includes(kind)
              ? "Save draft"
              : "Save changes",
          )}
        </button>
        <button type="button" onClick={close}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}
function Cards({ data, t }) {
  const cards = (
    <div className="peopleGrid identityCards">
      {data.rows.map((r) => (
        <article className="panel padBox" key={r.project + r.id}>
          <strong>
            {data.company} · {r.project}
          </strong>
          <h2>{r.name}</h2>
          <p>
            {t(r.details)} · {t(r.category)}
          </p>
          <b>
            {t("Labour ID")} · {r.id}
          </b>
        </article>
      ))}
    </div>
  );
  return (
    <>
      <div className="chips">
        <button className="primary" onClick={() => window.print()}>
          {t("Print this page")}
        </button>
        <span>
          {format(data.total)} {t("workers")}
        </span>
      </div>
      {cards}
      {createPortal(<div className="cardPrint">{cards}</div>, document.body)}
    </>
  );
}
function Facts({ r, t, kind }) {
  let facts = [];
  if (kind === "history")
    facts = [
      ["In", r.arrival || t("Not recorded")],
      ["Out", r.departure || t("Not recorded")],
    ];
  if (r.targetMilli)
    facts = [
      ["Target", format(r.targetMilli / 1000)],
      ["Achieved", format(r.achievedMilli / 1000)],
      ["Progress", format(r.progress) + "%"],
    ];
  if (kind === "compliance")
    facts = [
      ["Required", format(r.required)],
      ["Completed", format(r.completed)],
      ["Pending", format(r.pending)],
    ];
  if (kind === "session" || kind === "calendar")
    facts = r.legacy
      ? [["Participants", format(r.total)]]
      : [
          ["Participants", format(r.total)],
          ["Completed", format(r.completed)],
        ];
  if (!facts.length) return null;
  return (
    <dl className="facts">
      {facts.map(([key, val]) => (
        <div key={key}>
          <dt>{t(key)}</dt>
          <dd>{val}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Development(props) {
  const { data, page, route, go, t, language, busy, save, refresh } = props;
  const [kind, path] = developmentPages[page - 43];
  const [edit, setEdit] = useState(null);
  const [expanded, expand] = useState(route.id || "");
  const [history, toggle] = useState(route.id || "");
  const projects = data.projects.filter((s) => s.editable);
  const open = (index, r) => go(hr[index].path, "All", r.id, r.project);
  const finish = (id, project) => {
    setEdit(null);
    if (route.id === id) refresh();
    else go(hr[page].path, "All", id, project);
  };
  if (edit)
    return (
      <Editor
        {...props}
        kind={kind}
        projects={projects}
        {...edit}
        finish={finish}
        close={() => setEdit(null)}
      />
    );
  if (kind === "cards" && data.total)
    return (
      <section className="developmentDesk">
        <Cards data={data} t={t} />
      </section>
    );
  const form = edits[kind];
  return (
    <section className="developmentDesk">
      <div className="chips">
        {route.id ? (
          <button onClick={() => go(hr[page].path)}>
            {t("Back to register")}
          </button>
        ) : form && projects.length > 0 ? (
          <button className="primary" onClick={() => setEdit({ mode: "new" })}>
            {t(form[0])}
          </button>
        ) : null}
        <strong>
          {format(data.total)} {t("records")}
        </strong>
      </div>
      {!data.rows.length && <p>{t("No matching records")}</p>}
      <div className="peopleGrid">
        {data.rows.map((r) => {
          const draft = r.state === "DRAFT",
            manage = form && r.editable;
          const status = ["Completed", "APPROVED", "Valid", "Present"].includes(
            r.state,
          )
            ? "Done"
            : ["Expired", "Absent", "REJECTED"].includes(r.state)
              ? "Late"
              : "Waiting";
          const target =
            kind === "calendar"
              ? 50
              : kind === "self"
                ? r.kind === "profile"
                  ? 46
                  : 47
                : kind === "reviews"
                  ? 59
                  : kind === "performance" || kind === "teamGoals"
                    ? 58
                    : null;
          return (
            <article key={r.project + r.id}>
              <button
                type="button"
                className="workRow"
                aria-expanded={expanded === r.id}
                onClick={() => expand(expanded === r.id ? "" : r.id)}
              >
                <span>
                  <b>{r.title}</b>
                  <small>
                    {r.project}
                    {r.person && " · " + r.person}
                    {r.day && " · " + r.day}
                  </small>
                </span>
                <Status row={{ label: t(label(r.state)), status }} />
              </button>
              <div hidden={expanded !== r.id} className="staffDetail">
                {r.person && (
                  <p>
                    {r.name !== r.title ? r.name + " · " : ""}
                    {r.person}
                  </p>
                )}
                {r.value && (
                  <p>
                    {t("Requested value")} · {r.value}
                  </p>
                )}
                {r.details && <p>{t(r.details)}</p>}
                {r.day && (
                  <p className="muted">
                    {t(
                      kind === "certificates"
                        ? "Expiry date"
                        : r.kind === "letters"
                          ? "Needed by"
                          : r.kind === "goal"
                            ? "Due date"
                            : "Session date",
                    )}{" "}
                    · {r.day}
                  </p>
                )}
                {r.skill && (
                  <p>
                    {t("Skill level")} · {t(r.skill)}
                  </p>
                )}
                {r.kind === "course" && (
                  <p>{t(r.mandatory ? "Mandatory" : "Optional")}</p>
                )}
                <Facts {...{ r, t, kind }} />
                {r.attendees?.length > 0 && (
                  <details>
                    <summary>{t("Participants")}</summary>
                    {r.attendees.map((a) => (
                      <p key={a.id}>
                        {a.name} · {a.person} · {t(a.state)}{" "}
                        {a.skill && t(a.skill)}
                      </p>
                    ))}
                  </details>
                )}
                <div className="chips">
                  {target && (
                    <button onClick={() => open(target, r)}>
                      {t("Open record")}
                    </button>
                  )}
                  {manage && (!r.instanceId || r.canRevise) && (
                    <button onClick={() => setEdit({ row: r, mode: "edit" })}>
                      {t("Edit")}
                    </button>
                  )}
                  {manage && kind === "session" && (
                    <button
                      onClick={() => setEdit({ row: r, mode: "attendance" })}
                    >
                      {t("Record attendance")}
                    </button>
                  )}
                  {manage && kind === "goal" && r.state === "APPROVED" && (
                    <button
                      onClick={() => setEdit({ row: r, mode: "progress" })}
                    >
                      {t("Update progress")}
                    </button>
                  )}
                  {manage && draft && (
                    <button
                      disabled={busy}
                      className="primary"
                      onClick={() =>
                        save(
                          path + "/" + r.id + "/submit",
                          "POST",
                          { projectId: r.project, version: r.version },
                          () => finish(r.id, r.project),
                        )
                      }
                    >
                      {t("Submit for approval")}
                    </button>
                  )}
                  {r.instanceId && !target && (
                    <button
                      aria-expanded={history === r.id}
                      onClick={() => toggle(history === r.id ? "" : r.id)}
                    >
                      {t(
                        history === r.id
                          ? "Close"
                          : kind === "team"
                            ? "Review request"
                            : "Approval history",
                      )}
                    </button>
                  )}
                </div>
                {history === r.id && r.instanceId && !target && (
                  <ApprovalProtocol
                    docType="HR_STAFF_DOC"
                    docId={r.id}
                    language={language}
                    onChange={refresh}
                  />
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
