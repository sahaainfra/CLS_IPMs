import { useState } from "react";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { WorkRow, Status } from "../../platform/workdesk/WorkList";
import { hr } from "./index";

const number = (value) => value.toLocaleString("en-IN");
function staffLabel(r, code) {
  return r.name.endsWith(" · " + code) ? r.name : r.name + " · " + code;
}
function Onboarding({
  data,
  t,
  go,
  save,
  busy,
  pages,
  language,
  refresh,
  route,
  query,
}) {
  const selected = route.id;
  function select(code) {
    const { chip, ...options } = query;
    go(
      route.path,
      chip,
      code,
      route.project,
      Object.fromEntries(Object.entries(options).filter(([, v]) => v)),
      true,
    );
  }
  const row = data.rows.find((r) => r.id === selected) || data.rows[0];
  function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    save(
      "onboarding/" + row.id,
      "PUT",
      {
        projectId: row.project,
        version: row.version,
        induction: fields.has("induction"),
        safetyKit: fields.has("safetyKit"),
      },
      refresh,
    );
  }
  return (
    <>
      {!row ? (
        <p>{t("No matching people")}</p>
      ) : (
        <>
          <select
            aria-label={t("Employee")}
            value={row.id}
            onChange={(e) => select(e.target.value)}
          >
            {data.rows.map((r) => (
              <option key={r.id} value={r.id}>
                {staffLabel(r, r.id)}
              </option>
            ))}
          </select>
          <section className="panel padBox induction">
            <div className="heading">
              <strong>{row.projectName}</strong>
              <Status
                row={{
                  label: t(row.state),
                  status: row.state === "Done" ? "Done" : "Waiting",
                }}
              />
            </div>
            <dl className="facts">
              {Object.entries(row.docs).map(([type, state]) => (
                <div key={type}>
                  <dt>{t(type)}</dt>
                  <dd>{t(state)}</dd>
                </div>
              ))}
            </dl>
            <form key={row.id} onSubmit={submit}>
              <div className="siteChecks">
                {[
                  ["induction", "Site induction"],
                  ["safetyKit", "Safety kit"],
                ].map(([field, label]) => (
                  <label key={field}>
                    <input
                      type="checkbox"
                      name={field}
                      disabled={!row.canEdit}
                      defaultChecked={row[field]}
                    />
                    {t(label)}
                  </label>
                ))}
              </div>
              {row.canEdit && (
                <button className="primary" disabled={busy}>
                  {t("Save checklist")}
                </button>
              )}
            </form>
          </section>
          {row.docId && (
            <ApprovalProtocol
              language={language}
              docType="HR_WORK"
              docId={row.docId}
              onChange={refresh}
            />
          )}
        </>
      )}
      <div className="chips">
        {pages.includes(hr[5]) && (
          <button onClick={() => go(hr[5].path)}>{t(hr[5].label)}</button>
        )}
        {row && (
          <button onClick={() => go(hr[4].path, "All", row.id, row.project)}>
            {t(hr[4].label)}
          </button>
        )}
      </div>
    </>
  );
}

function display(row, kind, t) {
  const meta =
    kind === "shifts"
      ? row.start +
        " – " +
        row.end +
        (row.end < row.start ? " · " + t("Next day") : "") +
        " · " +
        number(row.breakMinutes) +
        " " +
        t("minutes break")
      : kind === "policies"
        ? number(row.minimumHoursMilli / 1000) +
          " " +
          t("hours minimum") +
          " · " +
          number(row.graceMinutes) +
          " " +
          t("minutes grace")
        : row.policy + " · " + row.effectiveFrom;
  const approved = row.state === "APPROVED";
  const label =
    approved && kind !== "assignments"
      ? "Active"
      : row.state[0] + row.state.slice(1).toLowerCase();
  return {
    title: row.name,
    meta,
    date: row.projectName,
    label: t(label),
    status: approved ? "Done" : "Waiting",
  };
}

function RuleForm({ data, t, busy, save, kind, open, cancel }) {
  const { item } = data;
  const sites = data.projects.filter((p) => data.editable.includes(p.code));
  const [project, choose] = useState(item?.project || sites[0]?.code);
  const policies = data.policies.filter((p) => p.project === project);
  const assignments = kind === "assignments";
  function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const fields = assignments
      ? f
      : kind === "shifts"
        ? { ...f, breakMinutes: Number(f.breakMinutes) }
        : {
            name: f.name,
            minimumHoursMilli: Math.round(Number(f.hours) * 1000),
            graceMinutes: Number(f.graceMinutes),
          };
    save(
      "attendance/" + kind + (item ? "/" + item.id : ""),
      item ? "PUT" : "POST",
      { ...fields, projectId: project, version: item?.version },
      open,
    );
  }
  return (
    <form className="fields panel padBox ruleEditor" onSubmit={submit}>
      <label>
        {t("Project")}
        <select
          value={project}
          disabled={!!item}
          onChange={(e) => choose(e.target.value)}
        >
          {sites.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {assignments ? (
        <>
          <label>
            {t("Employee")}
            <select
              key={"staff" + project}
              name="employee"
              required
              defaultValue={item?.employee || ""}
            >
              <option value="">{t("Choose employee")}</option>
              {data.employees
                .filter((r) => r.project === project)
                .map((r) => (
                  <option key={r.code} value={r.code}>
                    {staffLabel(r, r.code)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {t("Policy")}
            <select
              key={"policy" + project}
              name="policyId"
              required
              defaultValue={item?.policyId || ""}
            >
              <option value="">
                {t(policies.length ? "Choose policy" : "No approved policies")}
              </option>
              {policies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Effective from")}
            <input
              type="date"
              name="effectiveFrom"
              required
              defaultValue={item?.effectiveFrom}
            />
          </label>
        </>
      ) : (
        <>
          <label>
            {t(kind === "shifts" ? "Shift name" : "Policy name")}
            <input
              name="name"
              maxLength={100}
              required
              pattern=".*\S.*"
              defaultValue={item?.name}
            />
          </label>
          {kind === "shifts" ? (
            <>
              <div className="timePair">
                {["start", "end"].map((k, i) => (
                  <label key={k}>
                    {t(i ? "End" : "Start")}
                    <input
                      name={k}
                      type="time"
                      required
                      defaultValue={item?.[k]}
                    />
                  </label>
                ))}
              </div>
              <label>
                {t("Break minutes")}
                <input
                  type="number"
                  name="breakMinutes"
                  min="0"
                  max="1439"
                  required
                  defaultValue={item?.breakMinutes}
                />
              </label>
            </>
          ) : (
            <>
              <label>
                {t("Grace minutes")}
                <input
                  type="number"
                  name="graceMinutes"
                  min="0"
                  max="1439"
                  required
                  defaultValue={item?.graceMinutes}
                />
              </label>
              <label>
                {t("Minimum hours")}
                <input
                  type="number"
                  min="0.001"
                  step="0.001"
                  max="24"
                  name="hours"
                  required
                  defaultValue={item ? item.minimumHoursMilli / 1000 : ""}
                />
              </label>
            </>
          )}
        </>
      )}
      <div className="chips">
        <button
          className="primary"
          disabled={busy || (assignments && !policies.length)}
        >
          {t(item ? "Save changes" : "Save draft")}
        </button>
        <button type="button" onClick={cancel}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}

export function AttendancePages(props) {
  const { page, t, data, go, busy, save, refresh, language } = props;
  const [editing, edit] = useState(false);
  if (page === 13) return <Onboarding {...props} />;
  const kind = page < 16 ? "shifts" : page < 18 ? "policies" : "assignments";
  const editor = page < 16 ? 15 : page < 18 ? 17 : 18;
  const list = editor === 18 ? 18 : editor - 1;
  const item = data.item;
  const open = (r) => go(hr[editor].path, "All", r.id, r.project);
  const back = () => go(hr[list].path);
  const form = (
    <RuleForm
      {...props}
      kind={kind}
      open={(r) => {
        if (item) {
          edit(false);
          refresh();
        } else open(r);
      }}
      cancel={() =>
        item ? edit(false) : editor === 18 ? go(hr[16].path) : back()
      }
    />
  );
  if (editing) return form;
  if (item) {
    const info = display(item, kind, t);
    return (
      <section className="panel padBox detail">
        <Status row={info} />
        <h2>{info.title}</h2>
        <p>{item.projectName}</p>
        <p>{info.meta}</p>
        <div className="chips">
          {item.canEdit && (
            <>
              <button onClick={() => edit(true)}>{t("Edit")}</button>
              <button
                disabled={busy}
                className="primary"
                onClick={() =>
                  save(
                    "attendance/" + kind + "/" + item.id + "/submit",
                    "POST",
                    { version: item.version, projectId: item.project },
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
        {item.instanceId && (
          <ApprovalProtocol
            docType="HR_ATTENDANCE"
            docId={item.id}
            language={language}
            onChange={refresh}
          />
        )}
      </section>
    );
  }
  return (
    <>
      {page === editor ? (
        data.editable.length ? (
          form
        ) : (
          <p>{t("No permission")}</p>
        )
      ) : (
        <div className="chips">
          {data.editable.length > 0 && (
            <button className="primary" onClick={() => go(hr[editor].path)}>
              {t(page === 14 ? "New shift" : "New policy")}
            </button>
          )}
          <button onClick={() => go(hr[page === 14 ? 16 : 18].path)}>
            {t(hr[page === 14 ? 16 : 18].label)}
          </button>
        </div>
      )}
      {page === list && (
        <>
          {page === 18 && <h2>{t("Assigned policies")}</h2>}
          <div className="peopleGrid recruitList ruleList">
            {!data.total && <p>{t("No matching records")}</p>}
            {data.rows.map((r) => (
              <article className="panel" key={r.id}>
                <WorkRow row={display(r, kind, t)} onClick={() => open(r)} />
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );
}
