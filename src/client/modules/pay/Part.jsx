import { PageHeader } from "../../platform/workdesk/PageHeader";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { useEffect, useState } from "react";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { payReport } from "./reports/payReport.js";
import { readPart } from "./api.js";
import { Grid, Failure, format, Loading } from "./Payroll.jsx";
import { payText } from "./reportLabels.js";

function RunLines({ run, t }) {
  const [detail, set] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    readPart(
      "runs/" + encodeURIComponent(run.id),
      { projectId: run.projectId },
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) set(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) set({ error: true });
      });
    return () => controller.abort();
  }, [run.id, run.projectId]);
  if (!detail) return <Loading t={t} />;
  if (detail.error) return <p role="alert">{t("Run unavailable")}</p>;
  return (
    <section className="panel">
      {detail.lines.map((line) => (
        <div className="payLine payRecord" key={line.personId}>
          <strong>{line.name}</strong>
          <span>
            {t("Gross")} {format(line.gross)} · {t("Deductions")}{" "}
            {format(line.deductions)} · {t("Net")} {format(line.net)}
          </span>
        </div>
      ))}
    </section>
  );
}
function RunList({ data, t, actor, reload }) {
  const [selected, select] = useState(null);
  const r = data.find((row) => row.id === selected);
  return (
    <div className="payRuns">
      <div className="panel">
        {data.map((row) => (
          <WorkRow
            key={row.id}
            row={{
              title: t(row.kind === "PAY_RUN" ? "Salary" : "Wages"),
              meta: row.projectId,
              date: row.period,
              label: t(row.status),
              status: row.status === "APPROVED" ? "Done" : "Waiting",
            }}
            selected={row.id === selected}
            expanded={row.id === selected}
            onClick={() => select(row.id === selected ? null : row.id)}
          />
        ))}
      </div>
      {r && <RunLines key={"lines-" + r.id} run={r} t={t} />}
      {r && r.status !== "DRAFT" ? (
        <ApprovalProtocol
          key={r.id}
          docType={r.kind}
          docId={r.id}
          language={actor.language}
          onChange={() => reload()}
        />
      ) : (
        <div className="panel">
          {t(r ? "Not final" : "Select a run for approval history")}
        </div>
      )}
    </div>
  );
}
function Results({ part, actor, t, data, query, project, reload }) {
  if (part.statement)
    return (
      <Grid
        t={t}
        data={data}
        heading={null}
        standalone
        buttons={
          data.rows.length > 0 && (
            <DownloadButtons
              t={t}
              formats={data.formats}
              report={() => payReport(data, actor, query)}
            />
          )
        }
      />
    );
  const empty = <p>{t("No records for these filters")}</p>;
  if (!data.length) return empty;
  if (part.slug === "warnings")
    return data.map((group) => (
      <section className="panel" key={group.title}>
        <h2>
          {t(group.title)} · {group.rows.length}
        </h2>
        {!group.rows.length && empty}
        {group.rows.map((r) => (
          <div className="payLine payRecord" key={r.name + r.projectId}>
            <span>
              {r.name} · {r.projectId}
            </span>
            <strong>
              {r.bank
                ? t(r.bank)
                : r.days +
                  " " +
                  t("Payable days") +
                  " · " +
                  r.present +
                  " " +
                  t("Paid days")}
            </strong>
          </div>
        ))}
      </section>
    ));
  if (part.slug === "runs") return <RunList {...{ data, t, actor, reload }} />;
  return data.map((r) => (
    <section className="panel" key={r.projectId + r.period}>
      <h2>
        {r.name} · {r.code}
      </h2>
      <small>
        {r.projectId} · {r.period}
      </small>
      {Object.entries({
        gross: "Gross",
        pf: "Employee PF",
        esi: "Employee ESI",
        professionalTax: "Professional tax",
        tds: "TDS",
        deductions: "Deductions",
        net: "Net pay",
      }).map(([k, label]) => (
        <div key={k} className="payLine payRecord">
          <span>{t(label)}</span>
          <strong>{format(r[k])}</strong>
        </div>
      ))}
    </section>
  ));
}
export default function Part({ actor, project, part }) {
  const t = payText(actor.language);
  const params = new URLSearchParams(location.hash.split("?")[1]);
  const month =
    params.get("month") ||
    new Date()
      .toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" })
      .slice(0, 7);
  const [response, set] = useState(null),
    [version, update] = useState(0),
    [sent, notify] = useState("");
  const key =
    part.slug === "pt"
      ? "state"
      : part.slug === "bank-transfer"
        ? "bank"
        : null;
  const filter = key ? params.get(key) || "" : "";
  function change(next, choice) {
    const target = new URLSearchParams({ project, month: next });
    if (key && choice) target.set(key, choice);
    location.hash = part.path + "?" + target;
  }
  const query = {
    projectId: project,
    ...(part.slug !== "components" && { month }),
    ...(key && filter && { [key]: filter }),
  };
  const id = JSON.stringify([part.slug, query, version]);
  const path = part.statement
    ? "reports/" + part.slug
    : part.slug === "my-payslips"
      ? "my-statement"
      : part.slug;
  useEffect(() => {
    const ctl = new AbortController();
    readPart(path, JSON.parse(id)[1], ctl.signal)
      .then((data) => {
        if (!ctl.signal.aborted) set({ data, id });
      })
      .catch((error) => {
        if (!ctl.signal.aborted) set({ error, id });
      });
    return () => ctl.abort();
  }, [path, id]);
  const reload = (code = "") => {
    notify(typeof code === "string" ? code : "");
    update((n) => n + 1);
  };
  const { data, error } = response?.id === id ? response : {};
  return (
    <div className="payPage">
      <PageHeader
        t={t}
        title={t(part.label)}
        parent={actor.permissions.includes("pay.run.view") ? t("Payroll") : ""}
        back={() => {
          location.hash =
            (actor.permissions.includes("pay.run.view")
              ? "/payroll/costs"
              : "/home") +
            "?project=" +
            project;
        }}
      />
      {part.slug !== "components" && (
        <section className="kitToolbar payReportFields">
          <label>
            {t("Month")}
            <input
              type="month"
              value={month}
              onChange={(e) => {
                if (e.target.value) {
                  change(e.target.value, "");
                }
              }}
            />
          </label>
          {key && (
            <label>
              {t(key === "bank" ? "Bank" : "State")}
              <select
                value={filter}
                onChange={(e) => change(month, e.target.value)}
              >
                <option value="">{t("All")}</option>
                {data?.choices.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          )}
        </section>
      )}
      {sent && (
        <p role="status">
          {sent} · {t("Submitted")}
        </p>
      )}
      {error ? (
        <Failure {...{ t, error, retry: reload }} />
      ) : !data ? (
        <Loading t={t} />
      ) : (
        <div className="payPage" data-ready={part.slug}>
          <Results
            key={id}
            {...{ data, part, actor, query, project, t, reload }}
          />
        </div>
      )}
    </div>
  );
}
