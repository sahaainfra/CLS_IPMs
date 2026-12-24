import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { api } from "../../platform/api/client";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { reportDocument } from "../../platform/print/reportDocument";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { setupPath } from "../../../shared/finance";
import { setupReportsPath } from "../../../shared/financeReports";
import { cash } from "../../../shared/rupees";
import { todayIST } from "../../../shared/today";
import { finText, fullDate } from "./words";
import "./finance.css";
const dated = ["changes", "currencies"];
function setupFile(data, actor, project, query) {
  const { columns, digest } = data;
  const convert = (r) =>
    Object.fromEntries(
      Object.entries(r).map(([k, v]) => [
        k,
        v != null && columns.find((c) => c.key === k)?.type === "money"
          ? v / 100
          : v,
      ]),
    );
  return reportDocument({
    key: "fin-" + data.key,
    chain: data.chain,
    title: data.title + (data.stamp ? " · " + data.stamp : ""),
    user: actor,
    project: project === "all" ? "All" : project,
    period:
      query.from || query.to
        ? [query.from, query.to].map((d) => (d ? fullDate(d) : "…")).join(" – ")
        : fullDate(todayIST()),
    query: { ...query, digest },
    filters: "",
    paise: true,
    columns,
    rows: data.rows.map(convert),
    totals: convert(data.totals),
    notes: data.notes,
  });
}
const show = (value, column) =>
  value == null
    ? "—"
    : column.type === "money"
      ? cash(value)
      : column.type === "number"
        ? value.toLocaleString("en-IN")
        : value;
export default function SetupReports(props) {
  const { actor, route, go, scope } = props,
    t = finText(actor.language);
  const { data, error } = useServerData(true, "fin/setup-reports/catalog");
  if (!data)
    return (
      <div className="finMaster">
        <PageHeader
          t={t}
          title={t("Finance set-up reports")}
          back={() => go(setupPath)}
        />
        {error ? (
          <ApiState error={error} t={t} />
        ) : (
          <div className="panel padBox" role="status">
            {t("Loading")}
          </div>
        )}
      </div>
    );
  const report = data.reports.find((r) => r.key === route.id);
  if (report)
    return <Report key={report.key + scope} {...{ ...props, report, t }} />;
  const load = (key) => async () =>
    setupFile(
      await api("fin/setup-reports/" + key, { project: scope }),
      actor,
      scope,
      {},
    );
  return (
    <div className="finMaster">
      <PageHeader
        t={t}
        title={t("Finance set-up reports")}
        parent={t("Finance set-up")}
        back={() => go(setupPath)}
      />
      <ul className="panel finReports">
        {data.reports.map((r) => (
          <li key={r.key}>
            <button
              className="finOpen"
              onClick={() => go(setupReportsPath, "All", r.key, scope)}
            >
              {t(r.title)}
              <ChevronRight size={16} aria-hidden />
            </button>
            <DownloadButtons report={load(r.key)} t={t} />
          </li>
        ))}
      </ul>
    </div>
  );
}
function Report({ actor, report, scope, go, t }) {
  const phone = usePhone();
  const [query, set] = useState({}),
    [shown, more] = useState(100);
  const { data, error } = useServerData(
    true,
    "fin/setup-reports/" + report.key,
    scope,
    query,
  );
  const change = (e) => {
    const next = new Map(Object.entries(query));
    if (e.target.value) next.set(e.target.name, e.target.value);
    else next.delete(e.target.name);
    set(Object.fromEntries(next));
  };
  const [first, second, ...others] = data?.columns ?? [];
  const cell = (r, c) => t(show(r[c.key], c));
  return (
    <div className="finMaster finReport">
      <PageHeader
        t={t}
        title={t(report.title)}
        parent={t("Finance set-up reports")}
        back={() => go(setupReportsPath, "All", "", scope)}
      />
      <div className="finReportBar">
        {dated.includes(report.key) &&
          ["from", "to"].map((k) => (
            <label key={k}>
              {t(k === "from" ? "From" : "To")}
              <input
                type="date"
                name={k}
                value={query[k] ?? ""}
                onChange={change}
              />
            </label>
          ))}
        {data && (
          <DownloadButtons
            report={() => setupFile(data, actor, scope, query)}
            t={t}
          />
        )}
      </div>
      {!data ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <div className="panel padBox" role="status">
            {t("Loading")}
          </div>
        )
      ) : (
        <>
          {data.stamp && (
            <p>
              <span className="status Waiting">{t(data.stamp)}</span>
            </p>
          )}
          {!data.rows.length ? (
            <p className="panel padBox">{t("No matching records")}</p>
          ) : phone ? (
            <ul className="panel finRows">
              {data.rows.slice(0, shown).map((r, i) => (
                <li key={i}>
                  <b>
                    {[first, second]
                      .filter((c) => r[c.key] != null)
                      .map((c) => cell(r, c))
                      .join(" · ")}
                  </b>
                  <small>
                    {others
                      .filter((c) => r[c.key] != null)
                      .map((c) => t(c.label) + ": " + cell(r, c))
                      .join(" · ")}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <div className="panel finSheet">
              <table>
                <thead>
                  <tr>
                    {data.columns.map((c) => (
                      <th key={c.key} scope="col" data-type={c.type}>
                        {t(c.label)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.slice(0, shown).map((r, i) => (
                    <tr key={i}>
                      {data.columns.map((c) => (
                        <td key={c.key} data-type={c.type}>
                          {cell(r, c)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.rows.length > shown && (
            <button onClick={() => more((n) => n + 100)}>
              {t("Show more")} · {shown} / {data.rows.length}
            </button>
          )}
          <p className="finTotals">
            <b>{t("Total")}</b> ·{" "}
            {data.columns
              .filter((c) => data.totals[c.key] != null)
              .map((c) =>
                c.type === "text"
                  ? t(data.totals[c.key])
                  : t(c.label) + " " + cell(data.totals, c),
              )
              .join(" · ")}
          </p>
          {data.notes && <p className="muted">{t(data.notes)}</p>}
          <dl className="facts panel padBox">
            {[
              ["Generated by", actor.name],
              [
                "Approved by",
                data.signoff?.approvedBy.map((p) => p.by).join(", "),
              ],
              ["Authorised by", data.signoff?.authorisedBy?.by],
            ].map(([label, name]) => (
              <div key={label}>
                <dt>{t(label)}</dt>
                <dd>{name || "—"}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </div>
  );
}
