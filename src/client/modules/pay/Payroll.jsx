import { figureColumns, num } from "../../platform/workdesk/figures.js";
import { say } from "../../../shared/words/say.js";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { parts } from "./index.js";
import { useEffect, useState, useRef } from "react";
import { Download, ChevronRight } from "lucide-react";
import { ApiState } from "../../platform/workdesk/ApiState";
import {
  DownloadButtons,
  saveDownload,
} from "../../platform/print/DownloadButtons";
import { downloadRequest } from "../../platform/print/signOff";
import { loadReports, overview, readReport, readPart } from "./api";
import { payReport } from "./reports/payReport";
import { payText } from "./reportLabels";
import "./report.css";

function financialYear(month) {
  const start = Number(month.slice(0, 4)) - (month.slice(-2) < "04" ? 1 : 0);
  return start + "-" + String(start + 1).slice(-2);
}
const groupKeys = {
  Designation: "cost-by-designation",
  Project: "cost-by-project",
  Department: "cost-by-department",
  Staff: "cost-by-month",
};
export const format = (n) =>
  "₹" + (n / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const lakh = (n) =>
  "₹" +
  (n / 10000000).toLocaleString("en-IN", { maximumFractionDigits: 2 }) +
  "L";
function Summary({ data, t, language }) {
  const phone = usePhone();
  const [split, showSplit] = useState("");
  const max = Math.max(1, ...data.trend.flatMap((m) => [m.staff, m.wages]));
  const largest = Math.max(1, ...data.split.map((p) => p.range));
  return (
    <>
      <div className="stats payTiles">
        {[
          ["staff", "Staff cost"],
          ["year", "FY to date"],
          ["wages", "Worker wages"],
          ["average", "Per staff"],
        ].map(([key, label]) => (
          <button
            key={key}
            aria-label={t(label) + " " + format(data.summary[key])}
            aria-expanded={split === key}
            onClick={() => showSplit(split === key ? "" : key)}
          >
            <span title={t(label)}>
              {phone ? say(language, label, {}, { short: true }) : t(label)}
            </span>
            <strong title={format(data.summary[key])}>
              {lakh(data.summary[key])}
            </strong>
          </button>
        ))}
      </div>
      {split && (
        <div className="payLine" role="status">
          {data.split.map((p) => (
            <span key={p.name} title={p.name + " " + format(p[split])}>
              {p.name.startsWith("Not shared") ? t("Unshared") : p.name}{" "}
              <b>{lakh(p[split])}</b>
            </span>
          ))}
        </div>
      )}
      <div className="payCharts">
        <section className="panel">
          <div className="payLine">
            <h2>{t("Cost by month")}</h2>
            <small className="payLegend">
              {t("Staff")} <span />
              {t("Wages")} · ₹ {t("lakh")}
            </small>
          </div>
          <div className="payBars">
            {data.trend.map((m) => (
              <div
                key={m.month}
                title={
                  m.month + " · " + format(m.staff) + " / " + format(m.wages)
                }
              >
                <div>
                  {["staff", "wages"].map((k) => (
                    <span
                      key={k}
                      aria-label={
                        t(k === "staff" ? "Staff" : "Wages") + " " + lakh(m[k])
                      }
                      style={{ height: (100 * m[k]) / max + "%" }}
                    />
                  ))}
                </div>
                <small>
                  {new Date(m.month + "-01").toLocaleString("en-IN", {
                    month: data.trend.length > 10 ? "narrow" : "short",
                    timeZone: "UTC",
                  })}
                </small>
              </div>
            ))}
          </div>
        </section>
        <section className="panel">
          <h2>{t("Staff cost by project")}</h2>
          {data.split.map((p) => (
            <div className="payMeter" key={p.name}>
              <div className="payLine">
                <span>{t(p.name)}</span>
                <b>{format(p.range)}</b>
              </div>
              <div>
                <span
                  className="bar"
                  style={{ width: (p.range * 100) / largest + "%" }}
                />
              </div>
            </div>
          ))}
          {!data.split.length && <p>{t("No approved runs")}</p>}
        </section>
      </div>
    </>
  );
}
export function Grid({ data, t, buttons, heading, standalone = false }) {
  const [expanded, set] = useState(false);
  const [first, ...rest] = data.columns;
  const value = (r, c) =>
    r[c.key] == null
      ? "—"
      : c.type === "money"
        ? format(r[c.key])
        : t(String(r[c.key]));
  const figures = figureColumns(
    data.rows.map((r) => rest.map((c) => value(r, c))),
  );
  const label = (r) =>
    r.name === "Without designation" ? (
      <a href={"#/hr/employees?designation=none&project=" + data.project}>
        {t(r.name)} · {t("Review")}
      </a>
    ) : (
      value(r, first)
    );

  return (
    <section className="panel payGrid" id="pay-preview">
      <div className="payLine">
        {!standalone && <h2>{t(heading || data.title)}</h2>}
        <small>
          {data.from} – {data.to} · {t("Amounts in ₹")}
        </small>
        {buttons}
      </div>
      {!data.rows.length ? (
        <p>{t("No records for these filters")}</p>
      ) : (
        <>
          <div className="payTable">
            <table>
              <thead>
                <tr>
                  {data.columns.map((c, n) => (
                    <th key={c.key} className={num(figures[n - 1])}>
                      {t(c.label)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...data.rows, data.totals].map((r, i) => (
                  <tr key={i}>
                    <th>{label(r)}</th>
                    {rest.map((c, n) => (
                      <td key={c.key} className={num(figures[n])}>
                        {value(r, c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="payCards">
            {[
              ...(expanded ? data.rows : data.rows.slice(0, 5)),
              data.totals,
            ].map((r, i) => (
              <article key={i}>
                <details>
                  <summary className="workRow">
                    <strong>{label(r)}</strong>
                    {rest.length > 0 && (
                      <span>
                        {t(rest[0].label)} · {value(r, rest[0])}
                      </span>
                    )}
                  </summary>
                  <div>
                    {rest.map((c) => (
                      <span key={c.key}>
                        <small>{t(c.label)}</small>
                        {value(r, c)}
                      </span>
                    ))}
                  </div>
                </details>
              </article>
            ))}
            {data.rows.length > 5 && (
              <button onClick={() => set(!expanded)}>
                {t(expanded ? "Show less" : "See all")} ({data.rows.length})
              </button>
            )}
          </div>
        </>
      )}
      {data.notes && <small>{t(data.notes)}</small>}
    </section>
  );
}
export function Failure({ error, t, retry }) {
  return (
    <div>
      <ApiState error={error} t={t} />
      <button onClick={retry}>{t("Try again")}</button>
    </div>
  );
}
export default function Payroll({ actor, project, reports }) {
  const t = payText(actor.language);
  const [meta, setMeta] = useState(null),
    [error, fail] = useState(null),
    [refresh, update] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    loadReports(ctl.signal)
      .then((data) => {
        if (!ctl.signal.aborted) {
          setMeta(data);
          fail(null);
        }
      })
      .catch((e) => {
        if (!ctl.signal.aborted) fail(e);
      });
    return () => ctl.abort();
  }, [refresh]);
  const reload = () => update((n) => n + 1);
  if (error) return <Failure error={error} t={t} retry={reload} />;
  if (!meta) return <Loading t={t} />;
  if (meta.masked) return <p>{t("You can't see salaries")}</p>;
  return <Workspace {...{ meta, t, actor, project, reports, reload }} />;
}
function Workspace({ meta, t, actor, project, reports, reload }) {
  const params = new URLSearchParams(location.hash.split("?")[1]);
  const mode = params.get("period") || "Apr to now";
  const to = params.get("to") || meta.today;
  const fy = financialYear(to);
  const from = params.get("from") || fy.slice(0, 4) + "-04";
  const group = params.get("group") || "Designation";
  const selectedReport = meta.reports.find(
    (r) => r.key === params.get("report"),
  );
  const registerOnly =
    meta.reports.length === 1 && meta.reports[0].key === "salary-register";
  const key = registerOnly
    ? "salary-register"
    : selectedReport?.key ||
      (Object.hasOwn(groupKeys, group)
        ? groupKeys[group]
        : groupKeys.Designation);
  const [selected, pick] = useState([]),
    [pack, setPack] = useState(false),
    [status, progress] = useState("");
  const [loaded, set] = useState(null),
    [attempt, retry] = useState(0);
  const cache = useRef(new Map());
  const query = { from, to, projectId: project };
  const queryFor = (k) =>
    k === "yearly-cost" ? { fy, projectId: project } : query;
  const identity = JSON.stringify([query, key, attempt]);
  const data = loaded?.identity === identity ? loaded : null;
  const cacheKey = (k) => JSON.stringify([k, queryFor(k)]);
  const readCached = (id) => {
    const item = cache.current.get(id);
    return item && Date.now() - item.time < 30000 ? item.report : null;
  };
  function change(values) {
    const next = new URLSearchParams(params);
    next.set("project", project);
    for (const [k, v] of Object.entries(values))
      if (v) next.set(k, v);
      else next.delete(k);
    location.hash = "/payroll/reports?" + next;
  }
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const id = cacheKey(key);
    Promise.all([
      registerOnly
        ? readPart("runs", query, signal).then((runs) => ({ runs }))
        : overview(query, signal),
      reports ? readCached(id) || readReport(key, queryFor(key), signal) : null,
    ])
      .then(([home, report]) => {
        if (signal.aborted) return;
        if (report && !readCached(id)) {
          if (cache.current.size >= 24)
            cache.current.delete(cache.current.keys().next().value);
          cache.current.set(id, { time: Date.now(), report });
        }
        set({ identity, home, report });
        if (params.has("report"))
          requestAnimationFrame(() =>
            document.getElementById("pay-preview")?.scrollIntoView(),
          );
      })
      .catch((error) => {
        if (!signal.aborted) set({ identity, error });
      });
    return () => controller.abort();
  }, [identity, reports]);
  async function get(k, q = queryFor(k)) {
    const report = await readReport(k, q);
    return payReport(report, actor, q);
  }
  const buttons = (k, q = undefined) =>
    meta.formats.length > 0 && (
      <DownloadButtons
        key={identity + k + JSON.stringify(q)}
        formats={meta.formats}
        t={t}
        report={() => get(k, q)}
        onSaved={reload}
      />
    );
  async function downloadPack(format) {
    setPack(true);
    try {
      for (const [i, k] of selected.entries()) {
        progress(
          t("Preparing files…") + " " + (i + 1) + " / " + selected.length,
        );
        const doc = await get(k);
        await saveDownload(doc, downloadRequest(doc, format));
      }
      progress(t("Downloads ready"));
      reload();
      setPack(false);
    } catch {
      progress(t("Download failed · Try again"));
    }
  }
  const groups = Array.from(new Set(meta.reports.map((r) => r.group)));
  const title = reports ? "Payroll reports" : "Payroll";
  return (
    <div className="payPage">
      <PageHeader
        title={t(title)}
        t={t}
        back={() => {
          location.hash = "/pay/home?project=" + project;
        }}
        icon={
          reports ? (
            meta.formats.length > 0 && (
              <button
                className="primary"
                onClick={() => {
                  setPack(!pack);
                  progress("");
                }}
              >
                <Download size={17} />
                {t("Download pack")}
              </button>
            )
          ) : (
            <a
              className="primary"
              href={"#/payroll/reports?project=" + project}
            >
              {t("Reports")} <ChevronRight size={16} />
            </a>
          )
        }
      />
      <small className="paySubtitle">
        <span>
          {t("Approved staff costs and worker wages")} ·{" "}
          {new Date(to + "-01").toLocaleString(
            actor.language === "te" ? "te-IN" : "en-IN",
            { month: "short", year: "numeric", timeZone: "UTC" },
          )}
        </span>
      </small>
      {pack && (
        <section className="panel">
          <h2>{t("Choose reports")}</h2>
          <div className="payPick">
            {meta.reports.map((r) => (
              <label key={r.key}>
                <input
                  type="checkbox"
                  checked={selected.includes(r.key)}
                  onChange={(e) =>
                    pick(
                      e.target.checked
                        ? [...selected, r.key]
                        : selected.filter((k) => k !== r.key),
                    )
                  }
                />
                {t(r.name)}
              </label>
            ))}
          </div>
          {meta.formats.map((f) => (
            <button
              key={f}
              disabled={
                !selected.length || status.startsWith(t("Preparing files…"))
              }
              onClick={() => downloadPack(f)}
            >
              {f === "xlsx" ? "Excel" : "PDF"} ({selected.length})
            </button>
          ))}
        </section>
      )}
      {status && <p role="status">{status}</p>}
      {reports && (
        <div className="kitToolbar payFilters">
          <label>
            {t("Period")}
            <select
              value={mode}
              onChange={(e) =>
                change({
                  period: e.target.value,
                  to: meta.today,
                  from:
                    e.target.value === "Apr to now"
                      ? financialYear(meta.today).slice(0, 4) + "-04"
                      : meta.today,
                })
              }
            >
              {["This month", "Apr to now", "Month", "Range"].map((s) => (
                <option value={s} key={s}>
                  {t(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Project")}
            <select
              value={project}
              onChange={(e) => change({ project: e.target.value })}
            >
              <option value="all">{t("All")}</option>
              {meta.projects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code}
                </option>
              ))}
            </select>
          </label>
          {!registerOnly && (
            <label>
              {t("Group by")}
              <select
                value={group}
                onChange={(e) =>
                  change({ group: e.target.value, report: null })
                }
              >
                {Object.keys(groupKeys).map((s) => (
                  <option key={s} value={s}>
                    {t(s)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {mode === "Range" && (
            <label>
              {t("From")}
              <input
                type="month"
                value={from}
                onChange={(e) => change({ from: e.target.value })}
              />
            </label>
          )}
          {["Range", "Month"].includes(mode) && (
            <label>
              {t(mode === "Range" ? "To" : "Month")}
              <input
                type="month"
                value={to}
                onChange={(e) =>
                  change({
                    to: e.target.value,
                    from: mode === "Month" ? e.target.value : from,
                  })
                }
              />
            </label>
          )}
        </div>
      )}
      {data?.error ? (
        <Failure
          error={data.error}
          t={t}
          retry={() => {
            cache.current.clear();
            retry((n) => n + 1);
          }}
        />
      ) : !data ? (
        <div role="status" className="panel">
          {t("Reading months…")} {from} – {to}
          <Loading t={t} />
        </div>
      ) : (
        <>
          {!registerOnly && (
            <Summary data={data.home} language={actor.language} t={t} />
          )}
          {!reports && (
            <nav className="panel payLinks">
              {parts
                .filter((p) => actor.permissions.includes(p.permission))
                .map((p) => (
                  <a
                    key={p.slug}
                    href={"#" + p.path + "?project=" + project + "&month=" + to}
                  >
                    {t(p.label)}
                    <ChevronRight size={16} />
                  </a>
                ))}
            </nav>
          )}
          {reports && (
            <Grid
              key={identity}
              data={data.report}
              heading={
                !selectedReport && key === "cost-by-designation"
                  ? "Staff cost by designation"
                  : null
              }
              buttons={buttons(key)}
              t={t}
            />
          )}
          {reports && (
            <section className="panel">
              <h2>{t("All reports")}</h2>
              {groups.map((g) => (
                <div key={g}>
                  <h3>{t(g)}</h3>
                  {meta.reports
                    .filter((r) => r.group === g)
                    .map((r) => (
                      <div
                        className="payLine payEntry"
                        key={r.key}
                        data-report={r.key}
                      >
                        <button
                          onClick={() => {
                            change({ report: r.key });
                            document
                              .getElementById("pay-preview")
                              ?.scrollIntoView();
                          }}
                        >
                          <span>
                            {t(r.name)}
                            {r.last && (
                              <small>
                                {r.last.name} ·{" "}
                                {new Date(r.last.at).toLocaleString("en-IN", {
                                  timeZone: "Asia/Kolkata",
                                })}
                              </small>
                            )}
                          </span>
                          <ChevronRight size={16} />
                        </button>
                        {buttons(r.key)}
                      </div>
                    ))}
                </div>
              ))}
            </section>
          )}
          <section className="panel">
            <h2>{t("Runs")}</h2>
            {!data.home.runs.length && (
              <p>{t("No records for these filters")}</p>
            )}
            {data.home.runs.map((r) => (
              <div key={r.id} className="payLine payEntry">
                <div>
                  {r.projectId} · {r.period} ·{" "}
                  {t(r.kind === "PAY_RUN" ? "Salary" : "Wages")}{" "}
                  {r.status !== "APPROVED" && <small>{t("Not final")}</small>}
                </div>
                {buttons(
                  r.kind === "PAY_RUN" ? "salary-register" : "wage-register",
                  {
                    projectId: r.projectId,
                    from: r.period,
                    to: r.period,
                    runId: r.id,
                  },
                )}
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}

export function Loading({ t }) {
  return (
    <div role="status" aria-label={t("Loading…")} className="paySkeleton">
      <div />
      <div />
      <div />
    </div>
  );
}
