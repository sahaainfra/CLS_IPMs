import { MachineBadge } from "../../platform/design/MachineBadge";
import { useState } from "react";
import { api } from "../../platform/api/client";
import { ApiState } from "../../platform/workdesk/ApiState";
import { useServerData } from "../../platform/shell/useNavigation";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { reportDocument, display } from "../../platform/print/reportDocument";
import { plantText } from "./labels";
import "./plant.css";
const num = (n) => (n == null ? "—" : n.toLocaleString("en-IN"));
function periodRange(period, day) {
  if (!day) return {};
  const month = day.slice(0, 7),
    year = day.slice(0, 4);
  const end = new Date(Date.UTC(+year, +month.slice(5), 0))
    .toISOString()
    .slice(0, 10);
  const before = new Date(Date.parse(month + "-01") - 86400000)
    .toISOString()
    .slice(0, 10);
  if (period === "Last month")
    return { from: before.slice(0, 7) + "-01", to: before };
  if (period === "Year") return { from: year + "-01-01", to: year + "-12-31" };
  return { from: month + "-01", to: end };
}
function PaperMatrix({ r, t, change }) {
  const all = r.matrix;
  const visible = all.filter((m) => !r.action || m.missing || m.ending);
  return (
    <div className="stack">
      <div className="reportStats">
        {[
          ["Machines", all.length],
          [
            "All papers in order",
            all.filter((m) => !m.missing && !m.ending).length,
          ],
          ["Ending in 30 days", all.filter((m) => m.ending).length],
          ["Missing or ended", all.filter((m) => m.missing).length],
        ].map(([label, value]) => (
          <div className="panel padBox" key={label}>
            <small>{t(label)}</small>
            <strong>{num(value)}</strong>
          </div>
        ))}
      </div>
      <div className="chips">
        {["All papers", "Needs action", "Own", "Hired"].map((k) => (
          <button
            key={k}
            aria-pressed={
              k ===
              (r.action
                ? "Needs action"
                : r.owner === "all"
                  ? "All papers"
                  : r.owner === "own"
                    ? "Own"
                    : "Hired")
            }
            onClick={() => change(k)}
          >
            {t(k)}
          </button>
        ))}
      </div>
      {!!visible.length && (
        <div className="paperTable panel">
          <table>
            <thead>
              <tr>
                <th>{t("Machine")}</th>
                {visible[0].papers.map((p) => (
                  <th key={p.paper}>{t(p.paper)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((m) => (
                <tr key={m.code}>
                  <th>
                    <MachineBadge machine={m} size={32} />
                    {m.code} · {m.tag}
                  </th>
                  {m.papers.map((p) => (
                    <td
                      key={p.paper}
                      data-label={t(p.paper)}
                      className={
                        ["Ended", "Missing"].includes(p.status) ? "error" : ""
                      }
                    >
                      {["Valid", "Kept"].includes(p.status) ? "✓ " : ""}
                      {t(p.status)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
function View({ scope, actor, result: r, t, back, change }) {
  const note =
    r.key === "tank-book"
      ? "Whole tank balances for the selected machines"
      : r.key === "machine-rates"
        ? "Closed owning costs and dated approved hires"
        : "";
  async function document() {
    const { docId, docType, projectId } = r.single ?? {};
    if (docId) {
      const h = await api("workflow/protocol/signoff", {
        query: { docType, docId },
      });
      if (h.status !== "APPROVED" || h.projectId !== projectId)
        throw Error("Approval changed");
    }
    return reportDocument({
      key: "plant-" + r.key,
      chain: "plant",
      title: t(r.title),
      period: r.from + " – " + r.to,
      project: projectId || (scope === "all" ? "All" : scope),
      filters:
        t("Owner") + " · " + t(r.owner[0].toUpperCase() + r.owner.slice(1)),
      query: {
        from: r.from,
        to: r.to,
        owner: r.owner,
        digest: r.digest,
        action: r.action,
      },
      docType,
      docId,
      user: actor,
      columns: r.columns.map((c) => ({ ...c, label: t(c.label) })),
      rows: r.rows,
      totals: r.totals,
      notes: t(note),
    });
  }
  const facts = (row) => (
    <dl className="facts">
      {r.columns
        .filter((c) => Object.hasOwn(row, c.key))
        .map((c) => (
          <div key={c.key}>
            <dt>{t(c.label)}</dt>
            <dd>
              {row[c.key] == null
                ? "—"
                : (c.type === "money" ? "₹" : "") +
                  t(display(row[c.key], c.type))}
            </dd>
          </div>
        ))}
    </dl>
  );
  return (
    <section className="stack reportResult">
      <div className="heading">
        <h2>{t(r.title)}</h2>
        <button onClick={back}>{t("All reports")}</button>
      </div>
      <div className="panel padBox stack detail">
        <div className="heading">
          <strong>
            {t("Records")} · {num(r.rows.length)}
          </strong>
          <DownloadButtons report={document} t={t} />
        </div>
        {note && <small>{t(note)}</small>}
        {facts(r.totals)}
      </div>
      {!r.rows.length && <p>{t("No matching records")}</p>}
      {r.matrix ? (
        <PaperMatrix {...{ r, t, change }} />
      ) : (
        <div className="rentCards">
          {r.rows.map((row, i) => (
            <article className="panel padBox detail" key={i}>
              {facts(row)}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
export default function Reports({ scope, actor, go }) {
  const t = plantText(actor.language);
  const [due, filter] = useState(false);
  const [owner, own] = useState("all"),
    [period, choose] = useState("This month"),
    [key, pick] = useState("");
  const [version, bump] = useState(0);
  const initial = useServerData(
    actor.userId,
    "plant/reports",
    scope,
    undefined,
    String(version),
  );
  const range = periodRange(period, initial.data?.day);
  const q = { owner, ...range };
  const menu = useServerData(
    initial.data && actor.userId,
    "plant/reports",
    scope,
    q,
    String(version),
  );
  const m = menu.data;
  const selected = m?.reports.find((r) => r.key === key);
  const result = useServerData(
    selected && actor.userId,
    "plant/reports/" + key,
    scope,
    key === "machine-papers" && due ? { ...q, action: "due" } : q,
    String(version),
  );
  const error = initial.error || menu.error || result.error;
  const groups = [...new Set(m?.reports.map((r) => r.group))];
  return (
    <section className="plantRegister plantOps stack machineryReports">
      <div className="heading">
        <h1>{t("Machinery reports")}</h1>
        <button onClick={() => go("/plant/home", "All", "", scope)}>
          {t("Machinery")}
        </button>
      </div>
      {initial.data && (
        <div className="plantRateFilters panel padBox">
          <label>
            {t("Project")}
            <select
              value={scope}
              onChange={(e) => go("/plant/reports", "All", "", e.target.value)}
            >
              <option value="all">{t("All")}</option>
              {initial.data.projects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Period")}
            <select value={period} onChange={(e) => choose(e.target.value)}>
              {["This month", "Last month", "Year"].map((v) => (
                <option key={v} value={v}>
                  {t(v)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Owner")}
            <select
              value={owner}
              onChange={(e) => {
                own(e.target.value);
                filter(false);
              }}
            >
              {["All", "Own", "Hired"].map((v) => (
                <option key={v} value={v.toLowerCase()}>
                  {t(v)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {error ? (
        <>
          <ApiState error={error} t={t} />
          <button onClick={() => bump(version + 1)}>{t("Try again")}</button>
        </>
      ) : !m || (selected && !result.data) ? (
        <div role="status">{t("Loading")}</div>
      ) : selected ? (
        <View
          {...{ scope, actor, result: result.data, t }}
          change={(k) => {
            own(["Own", "Hired"].includes(k) ? k.toLowerCase() : "all");
            filter(k === "Needs action");
          }}
          back={() => {
            pick("");
            filter(false);
          }}
        />
      ) : (
        <>
          <div className="reportStats">
            {[
              ["Machines on site", m.tiles.machines],
              ["Hours", m.tiles.hours],
              ["Diesel (L)", m.tiles.diesel],
              ["Documents due", m.tiles.due],
            ].map(([label, n]) => (
              <div key={label} className="panel padBox">
                <small>{t(label)}</small>
                <strong>{num(n)}</strong>
              </div>
            ))}
          </div>
          <section className="panel padBox reportChart">
            <h2>{t("Hours by machine type")}</h2>
            <small>
              {m.from} – {m.to}
            </small>
            {!m.chart.length && <p>{t("No matching records")}</p>}
            {m.chart.map((c) => (
              <div key={c.label}>
                <span>{t(c.label)}</span>
                <span className="reportBar">
                  <span
                    style={{
                      width:
                        (c.hours / Math.max(1, m.chart[0].hours)) * 100 + "%",
                    }}
                  />
                </span>
                <strong>{num(c.hours)} h</strong>
              </div>
            ))}
          </section>
          <div className="rentCards">
            {groups.map((g) => (
              <section key={g} className="panel padBox reportGroup">
                <h2>{t(g)}</h2>
                {m.reports
                  .filter((r) => r.group === g)
                  .map((r) => (
                    <button
                      key={r.key}
                      onClick={() => {
                        pick(r.key);
                        window.scrollTo(0, 0);
                      }}
                    >
                      {t(r.title)} <span aria-hidden="true">›</span>
                    </button>
                  ))}
              </section>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
