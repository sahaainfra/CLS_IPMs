import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { Status, WorkRow } from "../../platform/workdesk/WorkList";
import { hr } from "./index";
const money = (n) =>
  (n / 100).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  });
function Project({ projects, value, change, t, locked }) {
  return (
    <label>
      {t("Project")}
      <select
        name="projectId"
        value={value}
        disabled={locked}
        onChange={(e) => change(e.target.value)}
      >
        {projects.map((p) => (
          <option key={p.code} value={p.code}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function WorkerForm({
  data,
  go,
  t,
  save,
  busy,
  person = undefined,
  cancel = undefined,
}) {
  const projects = data.projects.filter((p) => data.editable.includes(p.code));
  const [project, setProject] = useState(person?.project || projects[0]?.code);
  const [kind, setKind] = useState(person?.kind || "Own workers");
  if (!projects.length) return <p>{t("Only HR can register workers")}</p>;
  function submit(e) {
    e.preventDefault();
    const body = {
      ...Object.fromEntries(new FormData(e.currentTarget)),
      projectId: project,
      version: person?.version,
    };
    save(
      person ? "workers/" + person.id : "workers",
      person ? "PUT" : "POST",
      body,
      (r) => (cancel ? cancel(true) : go(hr[39].path, "All", r.id, r.project)),
    );
  }
  return (
    <form className="panel padBox fields labourForm" onSubmit={submit}>
      <label>
        {t("Full name")}
        <input
          required
          name="name"
          maxLength={80}
          defaultValue={person?.name}
        />
      </label>
      <label>
        {t("Trade")}
        <input
          required
          name="trade"
          maxLength={60}
          defaultValue={person?.trade}
        />
      </label>
      <Project
        {...{ projects, t }}
        value={project}
        change={setProject}
        locked={!!person}
      />
      <label>
        {t("Category")}
        <select
          name="kind"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          {["Own workers", "Subcontract"].map((k) => (
            <option key={k} value={k}>
              {t(k)}
            </option>
          ))}
        </select>
      </label>
      {kind === "Subcontract" && (
        <label>
          {t("Contractor")}
          <select
            key={project}
            required
            name="gang"
            defaultValue={person?.gang || ""}
          >
            <option value="">{t("Select a project contractor")}</option>
            {data.contractors
              .filter((c) => c.project === project)
              .map((c) => (
                <option key={c.name}>{c.name}</option>
              ))}
          </select>
        </label>
      )}
      <label>
        {t("Joining date")}
        <input name="joined" type="date" defaultValue={person?.joined || ""} />
      </label>
      <div className="chips">
        <button className="primary" disabled={busy}>
          {t(person ? "Save changes" : "Save worker")}
        </button>
        <button
          type="button"
          onClick={() => (cancel ? cancel(false) : go(hr[37].path))}
        >
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}
function Editor({ row, wage, data, t, busy, save, close }) {
  const projects = data.projects,
    contractors = useServerData(wage, "hr/contractors", "", {
      projectId: "all",
    }).data?.rows;
  const [project, setProject] = useState(row?.project || projects[0].code);
  function submit(e) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const values = wage
      ? {
          name: fields.get("name"),
          skill: fields.get("skill"),
          effective: fields.get("effective"),
          dailyPaise: Math.round(Number(fields.get("daily")) * 100),
          minimumPaise: Math.round(Number(fields.get("minimum")) * 100),
          contractor: fields.get("contractor") || undefined,
          otHourPaise: fields.get("overtime")
            ? Math.round(Number(fields.get("overtime")) * 100)
            : undefined,
        }
      : {
          name: row?.name || fields.get("name"),
          expires: fields.get("expires"),
        };
    save(
      (wage ? "wages" : "contractors") +
        (row ? "/" + encodeURIComponent(row.id) : ""),
      row ? "PUT" : "POST",
      { ...values, projectId: project, version: row?.version },
      (r) => close({ ...r, project }),
    );
  }
  return (
    <form className="panel padBox fields labourForm" onSubmit={submit}>
      <Project
        projects={projects}
        t={t}
        value={project}
        change={setProject}
        locked={!!row}
      />
      <label>
        {t(wage ? "Trade" : "Contractor")}
        <input
          name="name"
          required
          maxLength={wage ? 60 : 80}
          defaultValue={row?.name}
          readOnly={!!row && !wage}
        />
      </label>
      {wage ? (
        <>
          {/* The rate card of hired labour. The daily labour of the site reads it. */}
          <label>
            {t("Whose rate")}
            <select
              key={project}
              name="contractor"
              defaultValue={row?.contractor || ""}
            >
              <option value="">{t("Our gangs")}</option>
              {[
                ...new Set(
                  [
                    row?.contractor,
                    ...(contractors ?? [])
                      .filter((c) => c.project === project)
                      .map((c) => c.name),
                  ].filter(Boolean),
                ),
              ].map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            {t("Skill level")}
            <input
              name="skill"
              maxLength={40}
              required
              defaultValue={row?.skill}
            />
          </label>
          <label>
            {t("Effective from")}
            <input
              type="date"
              required
              name="effective"
              defaultValue={row?.effective}
            />
          </label>
          {["minimum", "daily"].map((k) => (
            <label key={k}>
              {t(k === "daily" ? "Daily rate" : "Daily minimum")} (₹)
              <input
                name={k}
                type="number"
                step="0.01"
                min="0.01"
                required
                defaultValue={row ? row[k + "Paise"] / 100 : ""}
              />
            </label>
          ))}
          <label>
            {t("Overtime for an hour")} (₹)
            <input
              name="overtime"
              type="number"
              step="0.01"
              min="0.01"
              defaultValue={row?.otHourPaise ? row.otHourPaise / 100 : ""}
            />
          </label>
        </>
      ) : (
        <label>
          {t("CLRA licence")} · {t("Expiry date")}
          <input
            name="expires"
            required
            type="date"
            defaultValue={row?.expires}
          />
        </label>
      )}
      <div className="chips">
        <button className="primary" disabled={busy}>
          {t(wage ? "Save draft" : "Save licence")}
        </button>
        <button type="button" onClick={() => close(false)}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}
export function Labour(props) {
  const { page, data, go, t, save, busy, refresh, language } = props;
  const wage = page === 42,
    detail = page === 41;
  const [edit, setEdit] = useState(null);
  const selectedId = wage ? props.route.id : "";
  const [selected, select] = useState(selectedId || "");
  if (edit)
    return (
      <Editor
        {...props}
        wage={wage}
        row={edit === "new" ? null : edit}
        close={(saved) => {
          setEdit(null);
          if (saved) {
            if (wage && saved.id !== selectedId)
              go(hr[42].path, "All", saved.id, saved.project);
            else if (page === 40)
              go(hr[41].path, "All", saved.id, saved.project);
            else refresh();
          }
        }}
      />
    );
  return (
    <section className="labourDesk">
      <div className="labourActions">
        {wage && data.demo && (
          <p className="muted">
            {!selectedId && (
              <b>
                {data.total.toLocaleString("en-IN")} {t("records")} ·{" "}
              </b>
            )}
            {t("Demo rates only. Verify statutory minimums before use.")}
          </p>
        )}

        {selectedId && (
          <button onClick={() => go(hr[42].path)}>
            {t("Back to register")}
          </button>
        )}
        {!detail && !selectedId && (
          <div className="chips">
            <button className="primary" onClick={() => setEdit("new")}>
              {t(wage ? "New rate" : "Add contractor")}
            </button>
            {!wage && (
              <strong>
                {data.total.toLocaleString("en-IN")} {t("records")}
              </strong>
            )}
          </div>
        )}
      </div>
      {!data.rows.length && <p>{t("No matching records")}</p>}
      <div className="peopleGrid recruitList requestRows">
        {data.rows.map((r) => {
          const label = t(r.state[0] + r.state.slice(1).toLowerCase());
          const status = ["Valid", "APPROVED"].includes(r.state)
            ? "Done"
            : ["Expired", "REJECTED"].includes(r.state)
              ? "Late"
              : "Waiting";
          if (!detail && !wage)
            return (
              <article className="panel" key={r.id}>
                <WorkRow
                  row={{
                    title: r.name,
                    permission: r.project,
                    label,
                    status,
                    date: r.expires,
                    meta:
                      t(r.document) +
                      " · " +
                      r.workers.toLocaleString("en-IN") +
                      " " +
                      t("workers"),
                  }}
                  onClick={() => go(hr[41].path, "All", r.id, r.project)}
                />
              </article>
            );
          const facts = wage
            ? [
                ["Daily rate", money(r.dailyPaise)],
                ["Daily minimum", money(r.minimumPaise)],
                ["Above minimum", money(r.marginPaise)],
                ["Effective from", r.effective],
                ...(r.otHourPaise
                  ? [["Overtime for an hour", money(r.otHourPaise)]]
                  : []),
                ...(r.contractor ? [["Contractor", r.contractor]] : []),
              ]
            : [
                ["Expiry date", r.expires],
                ["As of", r.day],
                ["Workers", r.workers.toLocaleString("en-IN")],
                ["Missing ID", r.missing.toLocaleString("en-IN")],
              ];
          return (
            <article className="panel padBox" key={r.id}>
              <div className="heading">
                <strong>{r.project}</strong>
                <Status row={{ label, status }} />
              </div>
              <h2>{r.name}</h2>
              <p>{t(wage ? r.skill : r.document)}</p>
              <dl className="facts">
                {facts.map(([key, value]) => (
                  <div key={key}>
                    <dt>{t(key)}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="chips">
                {!r.instanceId && (
                  <button onClick={() => setEdit(r)}>
                    {t(wage ? "Edit" : "Update licence")}
                  </button>
                )}
                {!wage && (
                  <button
                    onClick={() =>
                      go(hr[37].path, "All", "", r.project, { q: r.name })
                    }
                  >
                    {t("View workers")}
                  </button>
                )}
                {wage && !r.instanceId && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      save(
                        "wages/" + r.id + "/submit",
                        "POST",
                        { projectId: r.project, version: r.version },
                        () => {
                          if (selectedId) refresh();
                          else go(hr[42].path, "All", r.id, r.project);
                        },
                      )
                    }
                  >
                    {t("Submit for approval")}
                  </button>
                )}
                {r.instanceId && (
                  <button
                    aria-expanded={selected === r.id}
                    onClick={() => select(selected === r.id ? "" : r.id)}
                  >
                    {t(selected === r.id ? "Close" : "Approval history")}
                  </button>
                )}
              </div>
              {selected === r.id && r.instanceId && (
                <ApprovalProtocol
                  docType="HR_WAGE"
                  docId={r.id}
                  language={language}
                  onChange={refresh}
                />
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
