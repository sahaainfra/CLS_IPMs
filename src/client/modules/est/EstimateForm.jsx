import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { useWrite } from "./common";
export function EstimateForm({ projects, t, go, record = null }) {
  const r = record || {},
    s = r.settings || {};
  const [project, setProject] = useState(r.project_id || projects[0]?.code);
  const [day, setDay] = useState(
    r.basis_day ||
      new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
  );
  const [attempt, retry] = useState(0);
  const tax = useServerData(
    day && project,
    "est/taxes",
    project,
    { day },
    String(attempt),
  );
  const { save, error, busy } = useWrite(t);
  function submit(e) {
    e.preventDefault();
    /** @type {Record<string,any>} */
    const body = Object.fromEntries(new FormData(e.currentTarget));
    for (const k of ["overhead", "contingency", "escalation"])
      body[k] = Math.round(Number(body[k]) * 1000);
    save(
      record ? "edit" : "estimates",
      { ...body, projectId: project, id: r.id, version: r.version },
      ({ id }) => go("/est/estimate", "All", id, project),
    );
  }
  return (
    <>
      <PageHeader
        t={t}
        title={t(record ? "Edit estimate" : "New estimate")}
        parent={t("Estimates")}
        back={() => go("/est/estimates", "All", "", project)}
      />
      <form className="panel padBox estForm fields" onSubmit={submit}>
        <label>
          {t("Project")}
          <select
            name="projectId"
            disabled={!!record}
            value={project}
            onChange={(e) => setProject(e.target.value)}
          >
            {projects.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Tender reference")}
          <input name="tender" maxLength={200} defaultValue={s.tender} />
        </label>
        <label>
          {t("Title")}
          <input required name="title" maxLength={200} defaultValue={r.title} />
        </label>
        <label>
          {t("Region")}
          <input
            required
            name="region"
            maxLength={60}
            defaultValue={r.region}
          />
        </label>
        <label>
          {t("Basis date")}
          <input
            required
            name="basisDay"
            type="date"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
        <label>
          {t("Due")}
          <input
            required
            name="due"
            type="date"
            min={day}
            defaultValue={r.due_on}
          />
        </label>
        {Object.entries({
          overhead: "HO overhead",
          contingency: "Contingency",
          escalation: "Escalation",
        }).map(([k, label]) => (
          <label key={k}>
            {t(label)} %
            <input
              type="number"
              min={0}
              max={100}
              step="0.001"
              name={k}
              key={k + !!tax.data}
              defaultValue={(s[k] ?? tax.data?.defaults?.[k] ?? 0) / 1000}
            />
          </label>
        ))}
        {!record && tax.data?.profile && (
          <small>
            {t("Percentages come from the released profile of overheads and profit.")}{" "}
            {tax.data.profile}
          </small>
        )}
        <label>
          {t("Reason for changing the cost profile")}
          <input name="reason" maxLength={200} />
        </label>
        <label>
          {t("GST")} %
          <select
            key={project + day + !!tax.data}
            name="gstCode"
            defaultValue={s.gstCode || ""}
          >
            <option value="">{t("Not applicable")}</option>
            {tax.data?.rows.map((row) => (
              <option value={row.code} key={row.code}>
                {row.rate}% · {row.code}
              </option>
            ))}
          </select>
        </label>
        <small>{t("Confirm with tax adviser")}</small>
        {tax.error && (
          <button type="button" onClick={() => retry(attempt + 1)}>
            {t("Try again")}
          </button>
        )}
        {error}
        <button disabled={busy || !tax.data} className="primary">
          {t(record ? "Save changes" : "Save draft")}
        </button>
      </form>
    </>
  );
}
