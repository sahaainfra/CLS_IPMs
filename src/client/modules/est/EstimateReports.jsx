import { figureColumns } from "../../platform/workdesk/figures.js";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { estimateEntries } from "../../../shared/reportSignOff";
import { useState } from "react";
import { FileSpreadsheet, FileText, PackageOpen } from "lucide-react";
import { useServerData } from "../../platform/shell/useNavigation";
import { api } from "../../platform/api/client";
import { ReportPhoneView } from "../../platform/print/ReportPhoneView";
import { prepareDownload } from "../../platform/print/DownloadButtons";
import { downloadRequest } from "../../platform/print/signOff";
import { zip } from "../../platform/print/toXlsx";
import { display } from "../../platform/print/reportDocument";
import { estText } from "./labels";
import { Pending, num } from "./common";
import "./est.css";
import "./pages.css";
import "./estimateReports.css";

function saveFile(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function value(v, c) {
  return v == null
    ? "—"
    : c.type === "money"
      ? "₹" +
        v.toLocaleString("en-IN", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })
      : display(v, c.type);
}
function makeDoc(data, query, actor, t) {
  return {
    ...data,
    project: data.projectId === "all" ? "All" : data.projectId,
    user: actor,
    t,
    title:
      t(data.title) +
      (data.record
        ? " · " + data.record.code + " v" + data.record.version
        : ""),
    period: data.from + " – " + data.to,
    filters: t(data.title),
    query: { ...query, from: data.from, to: data.to, digest: data.digest },
    columns: data.columns.map((c) => ({ ...c, label: t(c.label) })),
    docType: data.single?.docType,
    docId: data.single?.docId,
    approved: !!data.single,
  };
}
async function fileFor(doc, type) {
  if (!doc.rows.length) throw Error("No matching records");
  if (doc.key === "priced-boq" && doc.record) {
    const query = new URLSearchParams({
      projectId: doc.record.project,
      withWbs: String(doc.query.withWbs),
      format: type,
      from: doc.from,
      to: doc.to,
    });
    if (doc.projectId === doc.record.project) query.set("digest", doc.digest);
    const res = await fetch(
      "/api/v1/est/estimates/" + doc.record.id + "/priced-boq?" + query,
      { headers: { "Idempotency-Key": crypto.randomUUID() } },
    );
    if (!res.ok) throw Error("Download failed");
    return {
      blob: await res.blob(),
      fileName:
        "priced-boq-" +
        doc.to.slice(0, 7) +
        "-" +
        doc.record.project +
        "." +
        type,
    };
  }
  const request = downloadRequest(doc, type);
  request.body.fileName =
    doc.key + "-" + doc.to.slice(0, 7) + "-" + doc.projectId + "." + type;
  return prepareDownload(doc, request);
}

export default function EstimateReports(props) {
  return <ReportBrowser key={props.scope} {...props} />;
}
function ReportBrowser({ actor, scope, go }) {
  const t = estText(actor.language);
  const [period, setPeriod] = useState("month"),
    [estimateId, chooseEstimate] = useState(""),
    [analysisId, chooseAnalysis] = useState(""),
    [withWbs, include] = useState(true);
  const [key, choose] = useState("estimate-register"),
    [pack, select] = useState([]),
    [busy, run] = useState(false),
    [error, fail] = useState(""),
    [rev, set] = useState(0);
  const reload = () => set(rev + 1);
  const options = { period, ...(estimateId ? { estimateId } : {}) };
  const menu = useServerData(
    actor.userId,
    "est/reports",
    scope,
    options,
    String(rev),
  );
  const data = menu.data;
  const entry = data?.reports.find((x) => x.key === key) || data?.reports[0];
  function queryFor(report) {
    const isAnalysis = [
      "rate-analysis",
      "schedule-comparison",
      "rate-impact",
      "analysis-register",
    ].includes(report);
    return {
      ...options,
      ...(isAnalysis && analysisId ? { analysisId } : {}),
      ...(report === "priced-boq" ? { withWbs: String(withWbs) } : {}),
    };
  }
  const result = useServerData(
    entry?.key,
    "est/reports/" + entry?.key,
    scope,
    queryFor(entry?.key),
    String(rev),
  );
  const letterhead = useServerData(
    actor.userId,
    "core/letterhead",
    "",
    undefined,
    String(rev),
  );
  const chains = useServerData(
    actor.userId,
    "core/signoff-chains",
    "",
    undefined,
    String(rev),
  );
  if (menu.error || !data)
    return <Pending error={menu.error} reload={reload} t={t} />;
  const selected = data.estimates.find((x) => x.id === estimateId);
  const groups = [...new Set(data.reports.map((x) => x.group))];
  const versions = selected
    ? data.estimates.filter(
        (x) => x.code === selected.code && x.project === selected.project,
      )
    : [];
  const r = result.data;
  const doc = r ? makeDoc(r, queryFor(r.key), actor, t) : null;
  const figures = doc
    ? figureColumns(
        doc.rows.map((row) => doc.columns.map((c) => value(row[c.key], c))),
      )
    : [];
  function phoneReport() {
    const chain = chains.data[r.chain],
      designations = [...chain.designations];
    if (r.projectAnalysis && chain.roles[1] === "COMMGR")
      designations[1] = "Project Manager";
    const previewSignOff = (history) =>
      estimateEntries(history, designations, r.projectAnalysis);
    return {
      ...doc,
      company: letterhead.data,
      rows: doc.rows.slice(0, 10),
      previewOnly: true,
      signOff: previewSignOff(null),
      previewSignOff,
    };
  }
  function reset() {
    chooseEstimate("");
    chooseAnalysis("");
    include(true);
    select([]);
    fail("");
  }
  function pick(id) {
    chooseEstimate(id);
    if (!id) include(true);
  }
  async function download(keys, ext = "") {
    run(true);
    fail("");
    try {
      const files = {};
      for (const k of keys) {
        const query = queryFor(k);
        const report = await api("est/reports/" + k, { project: scope, query });
        if (!report.rows.length) {
          fail(t(report.title) + " · " + t("No matching records"));
          return;
        }
        const current = makeDoc(report, query, actor, t);
        for (const format of ext ? [ext] : ["xlsx", "pdf"]) {
          const file = await fileFor(current, format);
          if (ext) {
            saveFile(file.blob, file.fileName);
            return;
          }
          files[file.fileName] = new Uint8Array(await file.blob.arrayBuffer());
        }
      }
      saveFile(
        zip(files, "application/zip"),
        "estimate-reports-" + data.to.slice(0, 7) + "-" + scope + ".zip",
      );
    } catch {
      fail(t("Download failed · Try again"));
    } finally {
      run(false);
    }
  }
  return (
    <section className="estPages estRecords stack estimateReports">
      <PageHeader
        t={t}
        title={t("Estimate reports")}
        parent={t("Estimates home")}
        back={() => go("/est/home", "All", "", scope)}
      />
      <div className="reportFilters">
        <label>
          {t("Period")}
          <select
            value={period}
            onChange={(e) => {
              reset();
              setPeriod(e.target.value);
            }}
          >
            {[
              ["month", "This month"],
              ["quarter", "This quarter"],
              ["year", "Year"],
            ].map(([v, s]) => (
              <option key={v} value={v}>
                {t(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Estimate")}
          <select
            value={selected?.code || ""}
            onChange={(e) =>
              pick(
                data.estimates.find((r) => r.code === e.target.value)?.id || "",
              )
            }
          >
            <option value="">{t("All estimates")}</option>
            {[...new Set(data.estimates.map((x) => x.code))].map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
        <label>
          {t("Version")}
          <select
            value={estimateId}
            disabled={!selected}
            onChange={(e) => pick(e.target.value)}
          >
            {!selected && <option value="">{t("All")}</option>}
            {versions.map((x) => (
              <option key={x.id} value={x.id}>
                {t("v")}
                {x.version} · {t(x.state)}
              </option>
            ))}
          </select>
        </label>
        {data.analyses.length > 0 && (
          <label>
            {t("Rate analysis")}
            <select
              value={analysisId}
              onChange={(e) => chooseAnalysis(e.target.value)}
            >
              <option value="">{t("All analyses")}</option>
              {data.analyses.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {t("v")}
                  {x.version}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <small>
        {data.from} – {data.to}
      </small>
      <div className="reportTiles">
        {Object.entries({
          inProgress: "Estimates in progress",
          unpriced: "Not priced",
          stale: "Out of date",
          waiting: "Waiting for approval",
        }).map(([k, label]) => (
          <button
            key={k}
            onClick={() =>
              choose(
                ["unpriced", "stale"].includes(k)
                  ? "pricing-gaps"
                  : "estimate-register",
              )
            }
          >
            <strong>{num(data.tiles[k])}</strong>
            {t(label)}
          </button>
        ))}
      </div>
      <div className="heading">
        <label className="reportCheck">
          <input
            type="checkbox"
            checked={withWbs}
            disabled={!selected}
            onChange={(e) => include(e.target.checked)}
          />
          {t("With WBS code")}
        </label>
        <button
          className="primary"
          disabled={busy || !pack.length}
          onClick={() => download(pack)}
        >
          <PackageOpen size={18} />
          {t("Download pack")} ({pack.length})
        </button>
      </div>
      {!selected && (
        <small>{t("Select one estimate for the client format")}</small>
      )}
      {busy && <p role="status">{t("Preparing files…")}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="reportWorkspace">
        <div className="reportIndex">
          {groups.map((group) => (
            <details
              className="panel padBox"
              key={group}
              open={entry?.group === group}
            >
              <summary>
                {t(group)} ·{" "}
                {data.reports.filter((x) => x.group === group).length}
              </summary>
              {data.reports
                .filter((x) => x.group === group)
                .map((x) => (
                  <article
                    key={x.key}
                    data-report={x.key}
                    className="reportCard"
                  >
                    <button
                      className="pickReport"
                      aria-pressed={x.key === entry.key}
                      onClick={() => {
                        choose(x.key);
                        if (window.innerWidth < 900)
                          document
                            .getElementById("estimatePreview")
                            ?.scrollIntoView({ block: "start" });
                      }}
                    >
                      {t(x.title)}
                    </button>
                    <div className="reportActions">
                      <label className="reportCheck">
                        <input
                          type="checkbox"
                          checked={pack.includes(x.key)}
                          onChange={(e) =>
                            select(
                              e.target.checked
                                ? [...pack, x.key]
                                : pack.filter((k) => k !== x.key),
                            )
                          }
                        />
                        {t("Pack")}
                      </label>
                      <button
                        disabled={busy}
                        onClick={() => download([x.key], "xlsx")}
                      >
                        <FileSpreadsheet size={16} /> {t("Excel")}
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => download([x.key], "pdf")}
                      >
                        <FileText size={16} /> {t("PDF")}
                      </button>
                    </div>
                  </article>
                ))}
            </details>
          ))}
        </div>
        <section id="estimatePreview" className="panel padBox stack">
          {!doc || result.error ? (
            <Pending error={result.error} reload={reload} t={t} />
          ) : (
            <>
              <div className="heading">
                <h2>{doc.title}</h2>
                <span>
                  {t("Preview")} · {Math.min(10, r.rows.length)} /{" "}
                  {num(r.rows.length)}
                </span>
              </div>
              {!r.rows.length ? (
                <p>{t("No matching records")}</p>
              ) : (
                <>
                  <div className="reportDesktop">
                    {!doc.approved && <b>{t("NOT APPROVED")}</b>}
                    <div className="reportScroll">
                      <table data-no-cards="">
                        <thead>
                          <tr>
                            {doc.columns.map((c, n) => (
                              <th
                                key={c.key}
                                className={figures[n] ? "num" : undefined}
                              >
                                {c.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {doc.rows.slice(0, 10).map((row, i) => (
                            <tr key={i}>
                              {doc.columns.map((c, n) => (
                                <td
                                  key={c.key}
                                  className={figures[n] ? "num" : undefined}
                                >
                                  {value(row[c.key], c)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            {doc.columns.map((c, n) => (
                              <td
                                key={c.key}
                                className={figures[n] ? "num" : undefined}
                              >
                                {value(doc.totals[c.key], c)}
                              </td>
                            ))}
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                    <p>{doc.notes}</p>
                  </div>
                  <div className="reportMobile">
                    {letterhead.data && chains.data ? (
                      <ReportPhoneView report={phoneReport()} />
                    ) : (
                      <Pending
                        error={letterhead.error || chains.error}
                        reload={reload}
                        t={t}
                      />
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </section>
  );
}
