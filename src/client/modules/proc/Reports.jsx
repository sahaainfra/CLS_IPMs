import { useState } from "react";
import { FileSpreadsheet, FileText } from "lucide-react";
import { comparisonsPath, ordersPath } from "../../../shared/procurement";
import { procReportGroups } from "../../../shared/procurementReports";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { fullDate } from "../fin/words";
import { Shell } from "./parts";
import { procText } from "./words";
import "../fin/finance.css";
import "./proc.css";
// Every report of the module. Excel is saved at once. PDF opens its pages
// first, and is saved from there.
export default function Reports({ actor, go, scope }) {
  const t = procText(actor.language),
    projectId = scope || "all",
    [version, refresh] = useState(0),
    [period, set] = useState({ from: "", to: "" }),
    [open, show] = useState(null),
    [busy, lock] = useState(""),
    [error, fail] = useState(null);
  const { data, error: refused } = useServerData(
    true,
    "proc/reports",
    "",
    {},
    String(version),
    true,
  );
  const title = t("Procurement reports"),
    back = () => go("/proc", "All", "", scope);
  if (!data) return <Shell {...{ title, back, t }} error={refused} />;
  const wrong = period.from && period.to && period.from > period.to;
  const query = (r, id) => ({
    projectId,
    ...(["period", "month"].includes(r.asks) ? period : {}),
    id,
  });
  const nameOf = (r, format) =>
    [r.key, period.from || period.to ? period.from + "_" + period.to : "all"]
      .join("-")
      .replace(/-all$/, "") +
    "." +
    format;
  async function excel(r, id) {
    lock(r.key);
    fail(null);
    try {
      const { blob } = await paperFile("proc/reports/" + r.key, {
        ...query(r, id),
        format: "xlsx",
      });
      saveBlob(blob, nameOf(r, "xlsx"));
      refresh((n) => n + 1);
    } catch (e) {
      fail({ key: r.key, text: e.message });
    } finally {
      lock("");
    }
  }
  return (
    <div className="finMaster procPage procReports">
      <PageHeader t={t} title={title} parent={t("Procurement")} back={back} />
      <div className="finReportBar">
        {["from", "to"].map((k) => (
          <label key={k}>
            {t(k === "from" ? "From" : "To")}
            <input
              type="date"
              value={period[k]}
              onChange={(e) => set({ ...period, [k]: e.target.value })}
            />
          </label>
        ))}
        <p className="procNote" role={wrong ? "alert" : undefined}>
          {t(
            wrong
              ? "Check the period"
              : "The period is for the reports marked with Period",
          )}
        </p>
      </div>
      {procReportGroups
        .map((group) => [group, data.reports.filter((r) => r.group === group)])
        .filter(([, rows]) => rows.length)
        .map(([group, rows]) => (
          <section key={group} className="panel" aria-label={t(group)}>
            <h2>{t(group)}</h2>
            <ul className="finReports">
              {rows.map((r) => (
                <Row
                  key={r.key + projectId}
                  {...{ r, t, projectId }}
                  disabled={!!busy || !!wrong}
                  waiting={busy === r.key}
                  error={error?.key === r.key && error.text}
                  excel={(id) => excel(r, id)}
                  pdf={(id) => show({ r, id })}
                />
              ))}
            </ul>
          </section>
        ))}
      {open && (
        <PrintSheet
          path={"proc/reports/" + open.r.key}
          fileName={nameOf(open.r, "pdf")}
          extra={{ ...query(open.r, open.id), format: "pdf" }}
          plain={open.r.asks !== "one"}
          t={t}
          language={actor.language}
          close={() => {
            show(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
function Row({ projectId, excel, pdf, disabled, ...row }) {
  const { r, t } = row,
    [id, choose] = useState(""),
    one = r.asks === "one";
  return (
    <ReportRow
      {...row}
      disabled={disabled || (one && !id)}
      excel={() => excel(id || undefined)}
      pdf={() => pdf(id || undefined)}
    >
      {one && <Choose {...{ r, t, projectId, id, choose }} name={t(r.title)} />}
    </ReportRow>
  );
}
// One report: what it is, what it asks, its last download and its two files.
/** @param {any} props */
export function ReportRow({
  r,
  t,
  disabled,
  waiting,
  error,
  excel,
  pdf,
  children,
}) {
  const name = t(r.title);
  return (
    <li>
      <div>
        <b>{name}</b>
        <small>
          {t(r.about)}
          {["period", "month", "card"].includes(r.asks) && " · " + t("Period")}
        </small>
        {children}
        <small>
          {r.last
            ? t("Last download") +
              ": " +
              r.last.name +
              " · " +
              fullDate(r.last.at)
            : t("Not downloaded yet")}
        </small>
        {waiting && <small role="status">{t("Preparing files…")}</small>}
        {error && <small role="alert">{t(error)}</small>}
      </div>
      <div className="chips downloads">
        <button
          type="button"
          disabled={disabled}
          aria-label={"Excel · " + name}
          onClick={excel}
        >
          <FileSpreadsheet size={16} aria-hidden />
          {t("Excel")}
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-label={"PDF · " + name}
          onClick={pdf}
        >
          <FileText size={16} aria-hidden />
          {t("PDF")}
        </button>
      </div>
    </li>
  );
}
// The order or the statement of a report about one document.
function Choose({ r, t, projectId, id, choose, name }) {
  const { data } = useServerData(
    true,
    (r.key === "order-print" ? ordersPath : comparisonsPath).slice(1),
    "",
    { projectId },
    "",
    true,
  );
  return (
    <select
      aria-label={name}
      value={id}
      onChange={(e) => choose(e.target.value)}
    >
      <option value="">{t(data ? "Choose" : "Loading")}</option>
      {data?.rows
        .filter((d) => d.type !== "OPENING")
        .map((d) => (
          <option key={d.id} value={d.id}>
            {d.reference} · {d.vendor ?? d.items.join(", ")}
          </option>
        ))}
    </select>
  );
}
