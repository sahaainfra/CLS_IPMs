import { useWords } from "../LanguagePicker.jsx";
import { DownloadButtons } from "./DownloadButtons";
import { display } from "./reportDocument";
import { useWorkflow } from "../workdesk/ApprovalProtocol";
import { documentQuery } from "../../modules/workflow/api";
import { protocolSignOff } from "./signOff";
export function ReportPhoneView({ report }) {
  return report.docType && report.docId != null ? (
    <WorkflowReport report={report} />
  ) : (
    <ReportBody report={report} />
  );
}
function WorkflowReport({ report }) {
  const t = useWords();
  const { data, error, retry } = useWorkflow(
    "protocol/signoff?" + documentQuery(report.docType, report.docId),
  );
  if (error) return <button onClick={retry}>{t("Try again")}</button>;
  if (!data) return <div aria-busy="true">…</div>;
  return (
    <ReportBody
      report={{
        ...report,
        approved: data.status === "APPROVED",
        signOff: report.previewSignOff?.(data) ?? protocolSignOff(data, report),
      }}
    />
  );
}
function ReportBody({ report }) {
  const t = useWords();
  return (
    <div className="register phoneReport">
      <h2>
        {report.company.name} · {report.title}
      </h2>
      <p>
        {report.period} · {report.project} · {report.filters}
      </p>
      {!report.approved && <b>{t("NOT APPROVED")}</b>}
      {[...report.rows, report.totals].map((row, i) => (
        <dl
          className={
            "panel padBox" + (i === report.rows.length ? " reportTotal" : "")
          }
          key={i}
        >
          {report.columns
            .filter(
              (c) => i !== report.rows.length || Object.hasOwn(row, c.key),
            )
            .map((c) => (
              <div style={{ display: "contents" }} key={c.key}>
                <dt>{c.label}</dt>
                <dd>{display(row[c.key], c.type)}</dd>
              </div>
            ))}
        </dl>
      ))}
      {report.notes && <p>{report.notes}</p>}
      {report.signOff.map((s) => (
        <div key={s.role}>
          <b>{report.t?.(s.role) ?? s.role}</b> {s.name} · {s.designation}{" "}
          {s.at}
        </div>
      ))}
      {report.printSettings?.footerText && (
        <p>{report.printSettings.footerText}</p>
      )}
      {!report.previewOnly && <DownloadButtons report={report} t={report.t} />}
    </div>
  );
}
