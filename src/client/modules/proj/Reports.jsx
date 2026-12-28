import { figureColumns, num } from "../../platform/workdesk/figures.js";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { FileSearch as SectionFileSearch } from "lucide-react";
import { useState } from "react";
import { FileSpreadsheet, FileText, PackageOpen } from "lucide-react";
import { useServerData } from "../../platform/shell/useNavigation";
import { api } from "../../platform/api/client";
import { ReportPhoneView } from "../../platform/print/ReportPhoneView";
import { prepareDownload } from "../../platform/print/DownloadButtons";
import { downloadRequest } from "../../platform/print/signOff";
import { display, reportDocument } from "../../platform/print/reportDocument";
import { zip } from "../../platform/print/toXlsx";
import { FigureTile } from "../../platform/workdesk/HomeWidgets";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { projectText } from "./labels";
import "./projects.css";
import "./reports.css";

const metrics = {
  setup: "Setup to finish",
  attention: "Late or at risk",
  terms: "Terms to check",
  advance: "Advance still to recover",
};
const periods = ["Since start", "This month", "This quarter", "Year"];
function dates(day, period) {
  if (!period || !day) return {};
  const year = day.slice(0, 4),
    month = Number(day.slice(5, 7));
  const start =
    period === 1 ? month : period === 2 ? month - ((month - 1) % 3) : 1;
  const end = new Date(Date.UTC(+year, start - 1 + [0, 1, 3, 12][period], 0));
  return {
    from: year + "-" + String(start).padStart(2, "0") + "-01",
    to: end.toISOString().slice(0, 10),
  };
}
function documentFor(d, company, t) {
  const convert = (r) =>
    Object.fromEntries(
      d.columns
        .filter((c) => Object.hasOwn(r, c.key))
        .map(({ key, type }) => {
          const v = r[key];
          return [
            key,
            v == null
              ? "—"
              : typeof v === "boolean"
                ? t(v ? "Yes" : "No")
                : type === "money"
                  ? v / 100
                  : v,
          ];
        }),
    );
  const micro = d.micro.map(convert);
  return reportDocument({
    ...d,
    ...d.single,
    project: d.projectId === "all" ? "All" : d.projectId,
    company,
    t,
    user: {},
    paise: true,
    kind: d.key === "project-data-sheet" ? "form" : "register",
    title: t(d.title),
    period: d.from.startsWith("1900")
      ? t("Since start") + " · " + d.asOf
      : d.from + " – " + d.to,
    filters: d.version || "",
    query: { from: d.from, to: d.to, version: d.version, digest: d.digest },
    columns: d.columns.map((c) => ({ ...c, label: t(c.label) })),
    rows: d.rows.map(convert),
    micro,
    totals: { project: t("Total"), ...convert(d.totals) },
    notes: micro.length
      ? t("Micro milestones") +
        " · " +
        t("Kept") +
        " " +
        d.totals.kept +
        " · " +
        t("Missed") +
        " " +
        d.totals.missed
      : "",
    previewOnly: true,
  });
}
function save(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
async function fileFor(doc, type) {
  const full =
    type === "pdf" ? { ...doc, rows: doc.rows.concat(doc.micro) } : doc;
  const req = downloadRequest(full, type);
  req.body.fileName =
    [doc.key, doc.asOf.slice(0, 7), doc.projectId].join("-") + "." + type;
  req.body.rowCount = doc.rows.length + doc.micro.length;
  return prepareDownload(full, req);
}
function Preview({ doc, t }) {
  if (!doc)
    return (
      <div role="status" className="panel padBox setupLoading">
        {t("Loading")}
      </div>
    );
  const rows = doc.rows.concat(doc.micro).slice(0, 10);
  const figures = figureColumns(
    rows.map((r) => doc.columns.map((c) => display(r[c.key], c.type))),
  );
  return (
    <section className="panel padBox reportPreview" aria-live="polite">
      <div className="prDesktop">
        <h2>{doc.title}</h2>
        <p>
          {doc.period} · {doc.project}
        </p>
        {!doc.approved && <b className="warn">{t("NOT APPROVED")}</b>}
        {rows.length > 0 && (
          <div className="prScroll" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  {doc.columns.map((c, n) => (
                    <th key={c.key} className={num(figures[n])}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...rows, doc.totals].map((r, i) => (
                  <tr key={i}>
                    {doc.columns.map((c, n) => (
                      <td key={c.key} className={num(figures[n])}>
                        {display(r[c.key], c.type)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {doc.notes}
      </div>
      <div className="prPhone">
        <ReportPhoneView report={{ ...doc, rows }} />
      </div>
      {!rows.length && <p>{t("No matching records")}</p>}
    </section>
  );
}
export default function Reports(props) {
  const { actor, scope } = props;
  const t = projectText(actor.language),
    phone = usePhone();
  const [key, pick] = useState("project-data-sheet"),
    [period, setPeriod] = useState(0),
    [version, setVersion] = useState(""),
    [pack, toggle] = useState([]),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [refresh, setRefresh] = useState(0);
  const menu = useServerData(
      true,
      "proj/reports",
      scope,
      undefined,
      String(refresh),
    ),
    data = menu.data;
  const letter = useServerData(
    true,
    "core/letterhead",
    "",
    undefined,
    String(refresh),
  );
  const entry = data?.reports.find((r) => r.key === key) || data?.reports[0];
  const query = (r) => ({
    ...dates(data?.asOf, period),
    ...(version && r?.group === "WBS and BOQ" ? { version } : {}),
  });
  const result = useServerData(
    entry?.key,
    "proj/reports/" + entry?.key,
    scope,
    query(entry),
    String(refresh),
  );
  const doc =
    result.data && letter.data && documentFor(result.data, letter.data, t);
  async function download(items, format = undefined) {
    setBusy(true);
    fail("");
    try {
      const files = {};
      for (const r of items) {
        const d = documentFor(
          await api("proj/reports/" + r.key, {
            project: scope,
            query: query(r),
          }),
          letter.data,
          t,
        );
        for (const type of format ? [format] : data.formats) {
          const file = await fileFor(d, type);
          if (format) return save(file.blob, file.fileName);
          files[file.fileName] = new Uint8Array(await file.blob.arrayBuffer());
        }
      }
      save(
        zip(files, "application/zip"),
        "project-reports-" + data.asOf.slice(0, 7) + "-" + scope + ".zip",
      );
    } catch (e) {
      fail(e.message || "Download failed");
    } finally {
      setBusy(false);
    }
  }
  const packButton = data?.formats.length > 0 && (
    <button
      className="primary"
      disabled={busy || !pack.length}
      onClick={() => download(data.reports.filter((r) => pack.includes(r.key)))}
    >
      <PackageOpen size={18} /> {t("Download pack")} ({pack.length})
    </button>
  );
  const issue = error || menu.error || letter.error || result.error;
  return (
    <div className="projPage prBrowser stack">
      <PageHeader
        t={t}
        parent={t("Projects")}
        back={() => props.go("/proj/home", "All", "", scope)}
        title={t("Project reports")}
      />
      {issue && (
        <p role="alert">
          {t(typeof issue === "string" ? issue : "Unable to load reports")}{" "}
          <button
            onClick={() => {
              fail("");
              setRefresh(refresh + 1);
            }}
          >
            {t("Try again")}
          </button>
        </p>
      )}
      {!data && !issue && (
        <div aria-busy="true" className="panel padBox setupLoading">
          {t("Loading")}
        </div>
      )}
      {data && (
        <>
          <div className="prFilters">
            <label>
              {t("Period")}{" "}
              <select
                value={period}
                onChange={(e) => setPeriod(+e.target.value)}
              >
                {periods.map((p, i) => (
                  <option key={p} value={i}>
                    {t(p)}
                  </option>
                ))}
              </select>
            </label>
            {scope !== "all" && data.versions.length > 0 && (
              <label>
                {t("BOQ version")}{" "}
                <select
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                >
                  <option value="">{t("Contract BOQ")}</option>
                  {data.versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.reference} · {t(v.state)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!phone && packButton}
          </div>
          <div className="prFigures stats">
            {Object.entries(data.tiles).map(([k, n]) => (
              <FigureTile
                key={k}
                label={t(metrics[k])}
                value={n}
                paise={k === "advance" ? n : null}
              />
            ))}
          </div>
          <div className="prGrid">
            <section>
              {[...new Set(data.reports.map((r) => r.group))].map((group) => (
                <section className="panel worklist" key={group}>
                  <div className="groupTitle">{t(group)}</div>
                  {data.reports
                    .filter((r) => r.group === group)
                    .map((r) => (
                      <article className="prChoice" key={r.key}>
                        {data.formats.length > 0 && (
                          <label className="prCheck">
                            <input
                              type="checkbox"
                              aria-label={t("Include") + " " + t(r.title)}
                              checked={pack.includes(r.key)}
                              onChange={(e) =>
                                toggle(
                                  e.target.checked
                                    ? [...pack, r.key]
                                    : pack.filter((x) => x !== r.key),
                                )
                              }
                            />
                          </label>
                        )}
                        <button
                          className="prName"
                          aria-pressed={entry.key === r.key}
                          onClick={() => pick(r.key)}
                        >
                          {t(r.title)}
                        </button>
                        {data.formats.map((f) => (
                          <button
                            key={f}
                            disabled={busy || !letter.data}
                            onClick={() => download([r], f)}
                          >
                            {f === "pdf" ? (
                              <>
                                <FileText size={16} /> {t("PDF")}
                              </>
                            ) : (
                              <>
                                <FileSpreadsheet size={16} /> {t("Excel")}
                              </>
                            )}
                          </button>
                        ))}
                        {entry.key === r.key && (
                          <div className="prPhone">
                            <DeskSection
                              title={t("Preview")}
                              icon={SectionFileSearch}
                              initial={false}
                            >
                              <Preview doc={doc} t={t} />
                            </DeskSection>
                          </div>
                        )}
                      </article>
                    ))}
                </section>
              ))}
            </section>
            <aside className="prDesktop">
              <Preview doc={doc} t={t} />
            </aside>
          </div>
          {phone && <PhoneActionBar t={t}>{packButton}</PhoneActionBar>}
        </>
      )}
    </div>
  );
}
