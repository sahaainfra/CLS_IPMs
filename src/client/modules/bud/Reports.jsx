import {useWords} from "../../platform/LanguagePicker.jsx";
import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { Toolbar } from "../../platform/workdesk/PageHeader";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { reportDocument } from "../../platform/print/reportDocument";
import { currency as money } from "./home/homeConfig";
import { Table, Tiles, pct } from "./Components";
import { Pending } from "./common";
import { todayIST } from "../../../shared/today.js";
export function budgetFile(data, actor, project, query) {
  const {
    columns,
    rows,
    totals,
    chain,
    stamp,
    notes,
    digest,
    single,
    title,
    approvals,
    gstRows,
  } = data;
  const convert = (r) =>
    Object.fromEntries(
      columns.map((c) => [
        c.key,
        r[c.key] == null ? "—" : c.type === "money" ? r[c.key] / 100 : r[c.key],
      ]),
    );
  return reportDocument({
    key: "bud-" + data.key,
    chain,
    title: title + (stamp ? " · " + stamp : ""),
    company: { name: actor.companyName },
    user: actor,
    project: project === "all" ? "All" : project,
    period: query.from ? query.from + " – " + query.to : "Since start",
    query: { ...query, digest },
    filters: rows[0]?.version || "All",
    paise: true,
    columns,
    rows: rows.map(convert),
    totals: convert(totals),
    gstRows: gstRows.map(convert),
    notes,
    approvals,
    ...single,
  });
}
export default function Reports({ ctx }) {
  const word = useWords();
  const [key, pick] = useState("summary"),
    [version, set] = useState(""),
    [period, periodSet] = useState("Since start"),
    [by, group] = useState("wbs"),
    [fromVersion, compare] = useState("");
  const catalog = useServerData(true, "bud/reports/catalog", ctx.scope);
  const versioned =
    ctx.scope !== "all" &&
    catalog.data?.reports.find((r) => r.key === key)?.part < 3;
  const today = new Date(todayIST()),
    start = new Date(today);
  start.setUTCDate(1);
  if (period === "Quarter")
    start.setUTCMonth(Math.floor(today.getUTCMonth() / 3) * 3);
  if (period === "Year") start.setUTCMonth(0);
  const query = {
    by,
    ...(version && versioned ? { version } : {}),
    ...(key === "compare" && fromVersion ? { fromVersion } : {}),
    ...(period === "Since start"
      ? {}
      : {
          from: start.toISOString().slice(0, 10),
          to: today.toISOString().slice(0, 10),
        }),
  };
  const { data, error } = useServerData(
    true,
    "bud/reports/" + key,
    ctx.scope,
    query,
  );
  const options = useServerData(ctx.scope !== "all", "bud/budgets", ctx.scope);
  const versions =
    options.data?.rows.map((v) => ({
      id: v.id,
      label: v.reference + " · Rev " + v.revision,
    })) || [];
  const s = data?.summary;
  return (
    <section className="stack">
      <Toolbar
        t={ctx.t}
        active={!!version || !!fromVersion || period !== "Since start"}
        search={
          <label>
            {word("Report")}
            <select value={key} onChange={(e) => pick(e.target.value)}>
              {catalog.data?.reports.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.title}
                </option>
              ))}
            </select>
          </label>
        }
        filters={
          <>
            {versioned && (
              <label>
                {word("Version")}
                <select value={version} onChange={(e) => set(e.target.value)}>
                  <option value="">
                    {["revision-summary", "compare"].includes(key)
                      ? "Latest"
                      : "In force"}
                  </option>
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {key === "compare" && (
              <>
                <label>
                  {word("From revision")}
                  <select
                    value={fromVersion}
                    onChange={(e) => compare(e.target.value)}
                  >
                    <option value="">{word("Previous")}</option>
                    {versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {word("View")}
                  <select value={by} onChange={(e) => group(e.target.value)}>
                    <option value="wbs">{word("WBS")}</option>
                    <option value="resource">{word("Resource")}</option>
                    <option value="cost_head">{word("Cost head")}</option>
                  </select>
                </label>
              </>
            )}
            <label>
              {word("Period")}
              <select
                value={period}
                onChange={(e) => periodSet(e.target.value)}
              >
                {["Since start", "Month", "Quarter", "Year"].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
          </>
        }
      />
      {s && (
        <Tiles
          values={{
            "Budget in force": s.cost,
            ["Margin · " + pct(s.sale ? (100 * s.margin) / s.sale : 0)]:
              s.margin,
            "Changes waiting": String(s.waiting),
            "Contingency left": s.contingency,
          }}
        />
      )}
      {!data ? (
        <Pending error={error} retry={ctx.retry} t={ctx.t} />
      ) : (
        <>
          <div className="budHead">
            <h2>{data.title}</h2>
            <DownloadButtons
              report={() => budgetFile(data, ctx.actor, ctx.scope, query)}
              formats={data.formats}
            />
          </div>
          {data.notes && <p>{data.notes}</p>}
          {!!data.rows.length && (
            <Table
              heads={data.columns.map((c) => c.label)}
              rows={data.rows
                .slice(0, 10)
                .map((r) =>
                  data.columns.map((c) =>
                    c.type === "money" ? money(r[c.key]) : (r[c.key] ?? "—"),
                  ),
                )}
            />
          )}
          {data.signoff && (
            <p>
              {word("Generated by")} {data.signoff.generatedBy.name} {word("· Approved by")}{" "}
              {data.signoff.approvedBy.map((s) => s.by).join(", ") || "—"} {word("· Authorised by")} {data.signoff.authorisedBy?.by || "—"}
            </p>
          )}
        </>
      )}
    </section>
  );
}
