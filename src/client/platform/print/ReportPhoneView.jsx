import { DownloadButtons } from "./DownloadButtons";
import { display } from "./reportDocument";
export function ReportPhoneView({ report }) {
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
