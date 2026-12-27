import {say} from "../../../shared/words/say.js";
import { useState, useEffect } from "react";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { reportDocument } from "../../platform/print/reportDocument";
import { api } from "../../platform/api/client";
import { words } from "./labels";
import "./updates.css";
export function Metrics({ data, t }) {
  return (
    <div className="band">
      {Object.entries(data).map(([key, value]) => (
        <div key={key} className="updateCount">
          <small>{t(key)}</small>
          <b>{String(value ?? "—")}</b>
        </div>
      ))}
    </div>
  );
}
export function Report({ title, reportKey, project, at, rows, filters, lang, source = {} }) {
  const doc = reportDocument({
    ...source,
    title,
    company: { name: "" },
    user: { name: "" },
    period: at,
    project: project || "All",
    chain: reportKey === "mdm-dashboard" ? "items" : reportKey === "pay-dashboard" ? "payroll" : reportKey === "hr-dashboard" ? "hr" : "projects",
    key: reportKey,
    approved: false,
    filters,
    totals: { label: words(lang)("Rows"), value: rows.length },
    notes: filters,
    columns: [
      { key: "label", label: title, width: 38 },
      { key: "value", label: filters, width: 62 },
    ],
    rows: rows.map(([label, value]) => ({
      label: String(label),
      value: String(value ?? "—"),
    })),
  });
  return <DownloadButtons report={doc} t={words(lang)} />;
}
export function Turnaround({ lang, project }) {
  const [rows, set] = useState(null),
    t = words(lang);
  useEffect(() => {
    api("workflow/turnaround", { project })
      .then(set)
      .catch(() => set(null));
  }, [project]);
  return (
    rows && (
      <details className="updates panel">
        <summary>
          {t("Turnaround")} · {rows.length}
        </summary>
        <Report
          title={t("Turnaround")}
          reportKey="turnaround"
          project={project}
          at={new Date().toISOString()}
          rows={rows.map((r) => [
            r.project + " · " + r.module + " · " + r.number + " · " + r.cycle,
            r.role +
              " · " +
              (r.approver || "—") +
              " · " +
              r.minutes +
              " min · " +
              r.queries +
              " questions · " +
              r.returns +
              " returns",
          ])}
          filters="Steps · minutes · questions · returns"
          lang={lang}
        />
        {rows.map((r, i) => (
          <div key={i} className="entry">
            {r.project} · {r.module} · {r.number} · {r.cycle}
            <b>
              {r.role} · {r.approver || "—"} · {r.minutes} {t("min")}
            </b>
            <small>
              {r.queries} {t("Questions")} · {r.returns} {t("Returned")}
            </small>
          </div>
        ))}
      </details>
    )
  );
}
export function Overview({ data, config, route, top = false }) {
  const [now, set] = useState(Date.now),
    s = data?.standard,
    lang = s?.language,
    t = config.text ?? words(lang);
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  if (!s) return null;
  const c = s.close;
  const left = (day) => (Date.parse(day) - Date.parse(c.day)) / 86400000;
  if (top)
    return (
      <div className="updates">
        {data.reportingDays && <small>{t(config.dateLabel ?? "Fleet date")} · {data.reportingDays.join(" · ")}</small>}
        {c?.outstanding ? (
          <details className="panel closeDetails">
            <summary className={c.late ? "warn" : ""}>
              {t("Month close")} · {c.period} · {c.final}/{c.count} ·{" "}
              {c.late ? t("Late") : Math.max(0,left(c.dept_due))+" "+t("Days left")}
            </summary>
            <div className="stack padBox">
              <small>{t("Due")} · {c.dept_due} ({Math.max(0,left(c.dept_due))} {t("Days left")}) · {t("MIS")} {c.final_due}</small>
              {c.outstanding.map(group=><div key={group.projectId}>
                <b>{group.projectId}</b>
                {group.lines.map(line=><div key={line}>{t(line)}</div>)}
              </div>)}
              {c.canOpen && <button onClick={()=>location.hash="/mis-close?project="+(route.project||"all")}>{t("Open full board")}</button>}
            </div>
          </details>
        ) : c && (
          <button
            className={c.late ? "warn" : ""}
            onClick={() =>
              (location.hash = "/mis-close?project=" + (route.project || "all"))
            }
          >
            {t("Month close")} · {c.period} · {c.final}/{c.count} · {c.dept_due}{" "}
            ({Math.max(0, left(c.dept_due))} {t("Days left")}) · {c.final_due} (
            {Math.max(0, left(c.final_due))} {t("Days left")})
            {c.late && " · " + c.lines.join(" · ")}
          </button>
        )}
        {s.alerts?.length > 0 && (
          <div className="alertStrip">
            {s.alerts.slice(0, 3).map((r, i) => (
              <button
                key={i}
                className={r.red ? "warn" : ""}
                onClick={() => (location.hash = r.link)}
              >
                {say(lang, r.title, r.values).split(" · ").map((part, index) => (
                  <span key={index}>{index ? " · " : ""}{part}</span>
                ))}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  const labels = data.tiles.map(
    (x) => {
      const label = config.tiles.find((k) => k.key === x.key)?.labelKey || x.key;
      return config.text ? t(label) : label;
    },
  );
  const stamp = new Date(data.asOf).toLocaleString(
    (lang ?? "en") + "-IN",
    { timeZone: "Asia/Kolkata" },
  );
  const a = s.approvals,
    b = s.changes;
  const metric = (key, n) => config.formatMetric?.(key, n) ?? n;
  const summary = [
    ...data.tiles.map((x, i) => [
      labels[i],
      metric(x.key, x.value) +
        (x.compare ? " · " + x.compare.word + " " + metric(x.key, x.compare.change) : ""),
    ]),
    ...(s.alerts || []).map((r) => [t("Alerts"), say(lang, r.title, r.values)]),
    ...Object.entries(a || {}).map(([k, n]) => [
      t("Approvals by age") + " · " + k,
      n,
    ]),
    ...Object.entries(b || {}).map(([k, n]) => [
      t("Changed since yesterday") + " · " + k,
      n,
    ]),
    ...data.work
      .filter(
        (w) => !route.chip || route.chip === "All" || w.status === route.chip,
      )
      .map((w) => [w.project + " · " + w.title, w.label + " · " + w.due]),
    ...(data.chart?.data || []).map(([k, ...v]) => [k, v.map((n,i)=>data.chart.categories ? t(data.chart.categories[i])+" "+n+"%" : n).join(" · ")]),
  ];
  if(data.reportingDays) summary.push([t(config.dateLabel ?? "Fleet date"),data.reportingDays.join(" · ")]);
  if (s.budget) summary.push([t("My budget"), t(s.budget)]);
  if (c)
    summary.push([
      t("Month close"),
      c.period + " · " + c.final + "/" + c.count,
    ]);
  return (
    <div className="updates">
      <div className="dayLine">
        {s.refreshMinutes && (
          <small>
            {t("As of")} · {stamp}{" "}
            {now - Date.parse(data.asOf) > s.refreshMinutes * 60000 && (
              <b className="warn">{t("Figures may be old")}</b>
            )}
          </small>
        )}
        {s.snapshot && (
          <details>
            <summary>{t("Dashboard snapshot")}</summary>
            <Report
              title={config.titleKey}
              reportKey={data.module + "-dashboard"}
              at={stamp}
              project={route.project}
              rows={summary}
              filters={
                (route.chip || "All") +
                " · " +
                data.projects.map((r) => r.code).join(", ")
              }
              lang={lang}
            />
          </details>
        )}
      </div>
      {data.tiles.some((x) => x.formula) && (
        <details className="panel">
          <summary>{t("How this number is made")}</summary>
          {data.tiles.map((x, i) => (
            <div className="entry" key={x.key}>
              <b>
                {labels[i]} · {metric(x.key, x.value).toLocaleString("en-IN")}
              </b>
              {config.text ? t(x.formula) : x.formula} · {x.filter?.projects.join(", ")}
            </div>
          ))}
        </details>
      )}
      {s.budget && <small>{t(s.budget)}</small>}
      {a && (
        <div className="panel stack">
          <b>{t("Approvals by age")}</b>
          <Metrics
            t={t}
            data={{
              "0–1 d": a.one,
              "2–3 d": a.three,
              "3+ d": a.older,
              "Past SLA": a.late,
              "Waiting on me": a.mine,
            }}
          />
        </div>
      )}
      {b && (
        <div className="panel">
          <b>{t("Changed since yesterday")}</b> · {t("New")} {b.new.toLocaleString("en-IN")} ·{" "}
          {t("Approved")} {b.approved} · {t("Returned")} {b.returned} ·{" "}
          {t("Overdue")} {b.overdue}
        </div>
      )}
      {s.hr?.map((r) => (
        <details className="panel" key={r.project}>
          <summary>
            {r.project} · {t("Leave cover")} · {r.covered}/{r.leave} ·{" "}
            {t("Payroll")}
          </summary>
          <div className="stack">
            {(r.bySite?.map((site) => t(site.site)) ?? r.sites).join(" · ")}
            {r.groups.map((g) => (
              <div key={g.kind}>
                {g.kind} · {g.present}/{g.headcount}
              </div>
            ))}
            <Metrics
              t={t}
              data={{
                Leave: r.leave,
                Covered: r.covered,
                Gaps: r.gaps,
                Joiners: r.joiners,
                Leavers: r.leavers,
                Requisitions: r.requisitions.length,
                "30 d": r.expiring,
                Probation: r.probation,
                Appraisals: r.appraisals,
                Exceptions: r.exceptions,
                Overtime: r.overtime + " / " + (r.overtimePlan ?? "—"),
              }}
            />
            {r.requisitions.map((x) => (
              <span key={x.number}>
                {x.number} · {x.age} {t("d")}
              </span>
            ))}
            {r.payroll && (
              <p>
                {t("Payroll")} · {r.payroll.attendance_gaps} {t("Gaps")} · ₹
                {r.payroll.statutory_paise / 100} · {r.payroll.statutory_due}
              </p>
            )}
            <button
              onClick={() => (location.hash = "/hr/cover?project=" + r.project)}
            >
              {t("Leave cover")}
            </button>
          </div>
        </details>
      ))}
    </div>
  );
}
