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
  const { data, error, retry } = useWorkflow(
    "protocol/signoff?" + documentQuery(report.docType, report.docId),
  );
  if (error) return <button onClick={retry}>Try again</button>;
  if (!data) return <div aria-busy="true">…</div>;
  return (
    <ReportBody
      report={{
        ...report,
        approved: data.status === "APPROVED",
        signOff: protocolSignOff(data),
      }}
    />
  );
}
function ReportBody({ report }) {
  return (
    <div className="register phoneReport">
      <h2>
        {report.company.name} · {report.title}
      </h2>
      {!report.approved && <b>NOT APPROVED</b>}
      {[...report.rows, report.totals].map((row, i) => (
        <dl className="panel padBox" key={i}>
          {report.columns.map((c) => (
            <div style={{ display: "contents" }} key={c.key}>
              <dt>{c.label}</dt>
              <dd>{display(row[c.key], c.type)}</dd>
            </div>
          ))}
        </dl>
      ))}
      {report.signOff.map((s) => (
        <div key={s.role}>
          <b>{s.role}</b> {s.name} · {s.designation} {s.at}
        </div>
      ))}
      <DownloadButtons report={report} />
    </div>
  );
}
