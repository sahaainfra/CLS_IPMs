import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { RevisionBadge } from "../../platform/workdesk/RevisionBadge";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { useEffect, useState, useRef } from "react";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { payReport } from "./reports/payReport.js";
import { readPart, submitComponent } from "./api.js";
import { Grid, Failure, format, Loading } from "./Payroll.jsx";
import { payText } from "./labels.js";

function Components({ data, actor, project, t, reload }) {
  const [selected, select] = useState(null),
    [files, show] = useState(null),
    [history, inspect] = useState(null),
    [error, fail] = useState(null),
    [busy, wait] = useState(false);
  const attempt = useRef(null);
  const write = actor.permissions.includes("pay.component.create");
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const body = {
      ...fields,
      projectId: project,
      code: selected?.code,
      amount: Math.round(Number(fields.amount) * 100),
    };
    const payload = JSON.stringify(body);
    if (attempt.current?.payload !== payload)
      attempt.current = { payload, key: crypto.randomUUID() };
    wait(true);
    fail(null);
    try {
      const result = await submitComponent(body, attempt.current.key);
      attempt.current = null;
      reload(result.code);
      select(null);
      form.reset();
    } catch (err) {
      fail(err);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {write &&
        (project === "all" ? (
          <p>{t("Select a project to edit components")}</p>
        ) : (
          <form
            className="panel payFields"
            onSubmit={submit}
            key={selected?.id || "new"}
          >
            <h2>
              {selected
                ? t("Revise") + " · " + selected.code
                : t("New component")}
            </h2>
            <label>
              {t("Name")}
              <input
                name="name"
                maxLength={120}
                required
                defaultValue={selected?.name}
              />
            </label>
            <label>
              {t("Amount")} (₹)
              <input
                type="number"
                name="amount"
                min="0"
                step="0.01"
                required
                defaultValue={selected ? selected.amount / 100 : ""}
              />
            </label>
            <label>
              {t("Effective from")}
              <input type="date" name="effectiveOn" required />
            </label>
            {selected && (
              <label>
                {t("Reason")}
                <input name="reason" minLength={10} required />
              </label>
            )}
            <button className="primary" disabled={busy}>
              {t(error ? "Try again" : "Submit for approval")}
            </button>
            {selected && (
              <button type="button" onClick={() => select(null)}>
                {t("Cancel")}
              </button>
            )}
            {error && <span role="alert">{error.message}</span>}
          </form>
        ))}
      {!data.length && <p>{t("No records for these filters")}</p>}
      {data.map((r) => (
        <article className="panel" key={r.id}>
          <div className="payLine">
            <h2>
              {r.name} · {r.code}
            </h2>
            <strong>{format(r.amount)}</strong>
          </div>
          <p>
            {r.projectId} · {r.effectiveOn}{" "}
            <RevisionBadge
              language={actor.language}
              revision={{
                revNo: r.revision,
                status: r.status,
                inForce: r.status === "APPROVED_IN_FORCE",
              }}
            />
          </p>
          {r.reason && <p>{r.reason}</p>}
          <div className="payLine">
            {write &&
              project === r.projectId &&
              r.status === "APPROVED_IN_FORCE" && (
                <button
                  onClick={() => {
                    select(r);
                    window.scrollTo(0, 0);
                  }}
                >
                  {t("Revise")}
                </button>
              )}
            <button onClick={() => inspect(history === r.id ? null : r.id)}>
              {t("Approval history")}
            </button>
            {r.revisionId != null && (
              <button onClick={() => show(files === r.id ? null : r.id)}>
                {t("Files and photos")}
              </button>
            )}
          </div>
          {history === r.id && (
            <ApprovalProtocol
              docType="PAY_COMPONENT"
              docId={r.id}
              language={actor.language}
              onChange={() => reload()}
            />
          )}
          {files === r.id && (
            <RecordFiles
              actor={actor}
              projectId={r.projectId}
              entityType="core_revisions"
              entityId={r.revisionId}
              kind={
                r.status === "APPROVED_IN_FORCE"
                  ? "PROOF_AFTER_APPROVAL"
                  : "PROOF"
              }
              language={actor.language}
              canAttach={
                write && ["APPROVED_IN_FORCE", "RETURNED"].includes(r.status)
              }
            />
          )}
        </article>
      ))}
    </>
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
  if (part.slug === "components")
    return <Components {...{ data, actor, t, project, reload }} />;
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
  const path = part.statement ? "reports/" + part.slug : part.slug;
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
      <div className="payLine payTitle">
        <h1>{t(part.label)}</h1>
        {actor.permissions.includes("pay.run.view") && (
          <a className="primary" href={"#/payroll?project=" + project}>
            {t("Payroll")}
          </a>
        )}
      </div>
      {part.slug !== "components" && (
        <section className="panel payFields">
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
