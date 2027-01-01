import { severities } from "../../../shared/qa";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { Calculator as SectionCalculator, Star as SectionStar } from "lucide-react";
import {ClientBills} from "./BillComparison";
import "./measurements.css";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { dashboardText } from "../../../shared/i18n/subDashboard";
import { api } from "../../platform/api/client";
import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { Shell } from "../proc/parts";
import { fullDate } from "../fin/words";
import { cash } from "../../../shared/rupees";
import { pct } from "./registrationForm";
import { subText } from "./words";
import { BudgetComparisonTable } from "./BudgetComparisonTable";
import { HindranceRows } from "./HindranceRows";
import "./subcontracts.css";
import "./dashboard.css";
const labels = {
  billed: "Billed",
  retention: "Retention held",
  payable: "Net payable now",
  value: "Work order value",
  measured: "Measured",
  paid: "Paid",
  left: "Advance left",
  approvedNotes: "Debit notes",
  unbilled: "Measured not billed",
  given: "Advance given",
  recovered: "Advance recovered",
  disputedNotes: "Disputed notes",
  materialPending: "Material to recover",
  materialRecovered: "Material recovered",
  held: "On hold",
  security: "Security deposit held",
};
const explanations = {
  value: "Sum of live work order lines",
  measured: "Opening certificates plus checked measurements",
  billed: "Opening certificates plus approved gross bills",
  payable: "Approved net bills awaiting payment",
  retention: "Opening retention plus deductions less releases",
  left: "Advances given less recoveries",
  approvedNotes: "Approved debit notes only",
  unbilled: "Measured less billed",
  held: "Approved net bills with payment holds",
};
const percent = (n) => (n == null ? "—" : pct(Math.round(n * 100)));
export default function SubDashboard({ actor, scope, route, go, hasPath }) {
  const t = dashboardText(actor.language, subText(actor.language)),
    title = t("Subcontractor dashboard"),
    back = () => go("/ctr/subcontractors", "All", "", scope);
  const [version, refresh] = useState(0);
  const { data, error } = useServerData(
    !!route.id,
    "ctr/subcontractors/" + route.id + "/dashboard",
    "",
    { projectId: scope || "all" },
    String(version),
    true,
  );
  if (!route.id)
    return <Shell {...{ title, back, t }} selection="Choose a subcontractor" />;
  if (!data) return <Shell {...{ title, back, error, t }} />;
  return (
    <div className="subPage subOverview stack">
      <PageHeader {...{ title, t, back }} parent={t("Subcontracts")} />
      {data.rows.map((r) => (
        <Project
          reload={() => refresh((v) => v + 1)}
          key={r.projectId + r.firm.id}
          {...{ r, t, go, hasPath }}
        />
      ))}
    </div>
  );
}
function Alerts({ r, t }) {
  const { firm, site, alerts } = r;
  const counts = [
    [firm.expired, "expired"],
    [firm.missing, "missing"],
    [firm.due, "expiring"],
    [alerts.ending, "Guarantees ending within 90 days"],
    [alerts.overdue, "Past due"],
    [alerts.behind, "Behind"],
    [site.openNcrs?.length, "Open NCRs"],
  ].filter(([count]) => count);
  const labour = site.labour[0];
  if (!firm.hold && !counts.length && !site.stale && !labour?.shortfall)
    return null;
  return (
    <aside className="subAlerts" aria-label={t("Alerts")}>
      {firm.hold && (
        <strong className="scrDanger">
          {t("Payment on hold")} · {firm.hold}
        </strong>
      )}
      {counts.map(([count, label]) => (
        <span key={label}>
          {t(label)} · {count}
        </span>
      ))}
      {labour?.shortfall && (
        <span>
          {t("Shortfall")} · {labour.actual} / {labour.committed} ·{" "}
          {fullDate(labour.day)}
        </span>
      )}
      {site.stale && (
        <span>
          {t("Stale data")}
          {site.asOf && " · " + fullDate(site.asOf)}
        </span>
      )}
    </aside>
  );
}
function Project({ r, t, go, hasPath, reload }) {
  const { firm: f, balances: b, ratings, projectId } = r,
    phone = usePhone();
  const [more, expand] = useState(false),
    [compare, show] = useState(false);
  const latest = ratings[0],
    full = !phone || more;
  return (
    <article className="stack">
      <section className="panel padBox">
        <h2>
          {f.name} · {projectId}
        </h2>
        <div>
          {f.reference} · {t("Class")} {f.class || "—"} · {f.trades.join(", ")}{" "}
          · {t("TDS")} {pct(f.tds.rateBp)} · {t("MSME")} {f.msme || "—"}
        </div>
        <div>
          {t("Registration")} · {t(f.state)} {f.validTo && fullDate(f.validTo)}
        </div>
        <Alerts r={r} t={t} />
      </section>
      <div className={full ? "subFigures" : "subFigures subSummary"}>
        {b &&
          Object.entries(labels)
            .slice(0, full ? undefined : 3)
            .map(([k, label]) => (
              <div className="panel padBox" key={k}>
                <small>{t(label)}</small>
                <strong>
                  {b[k] == null ? t("Not posted yet (Step 23)") : cash(b[k])}
                </strong>
                {full && r.previous?.[k] != null && (
                  <small>
                    {fullDate(r.previous.through)} · {cash(r.previous[k])}
                  </small>
                )}
                {full && explanations[k] && (
                  <DeskSection title={t("Calculation")} icon={SectionCalculator} initial={false}>
                    {t(explanations[k])}
                  </DeskSection>
                )}
              </div>
            ))}
        <div className="panel padBox">
          <small>{t("Rating")}</small>
          <strong>{latest ? latest.score + " · " + latest.band : "—"}</strong>
        </div>
      </div>
      <section className="panel padBox">
        <h2>
          {t("Work orders")} · {r.orders.length}
        </h2>
        {r.pendingReturns?.map(l=><button key={l.reference+l.id} onClick={()=>go("/ctr/work-orders","All",l.id,r.projectId,{tab:"material"})}>{l.reference} · {t(l.word)} {l.late>0&&l.late+" "+t("days")} · {(l.quantity/1000).toFixed(3)} {l.unit} · {fullDate(l.due)}</button>)}
        {r.orders.map((o) => (
          <div key={o.reference} className="subPace">
            <strong>
              {o.reference} · {t("Rev")} {o.revision}{" "}
              {o.value != null && cash(o.value)} · {t(o.pace)}
            </strong>
            {o.nextMilestone && (
              <small>
                {o.nextMilestone.title} · {fullDate(o.nextMilestone.finish)}
              </small>
            )}
            {[
              [t("Certified"), o.certified],
              [t("Time gone"), o.elapsed],
            ].map(([label, n]) => (
              <div key={label}>
                <span>{label}</span>
                <progress max="100" value={n ?? 0} />
                <span>{percent(n)}</span>
              </div>
            ))}
          </div>
        ))}
      </section>
      <section className="panel padBox">
        <h2>{t("Pipeline")}</h2>
        <div>
          {f.due} {t("expiring")} · {f.expired} {t("expired")} · {f.missing}{" "}
          {t("missing")}
        </div>
        {r.pipeline.map((d) => (
          <div key={d.reference}>
            {d.reference} · {t(d.state)} · {d.age} {t("days")} {d.owner}{" "}
            {d.due && fullDate(d.due.slice(0, 10))}
          </div>
        ))}
        {r.expiring.map((d) => (
          <div key={d.key}>
            {t(d.label)} · {fullDate(d.validTo)}
          </div>
        ))}
        {r.guarantees.map((g) => (
          <div key={g.reference}>
            {g.reference} · {t("Guarantee")} · {fullDate(g.expires)}
          </div>
        ))}
      </section>
      {phone && (
        <button onClick={() => expand(!more)}>
          {t(full ? "Show less" : "Show all")}
        </button>
      )}
      {full && (
        <>
          <section className="panel padBox">
            <h2>
              {t("Labour")} · {t("Last 14 days")}
            </h2>
            {r.site.stale && <strong>{t("Stale data")}</strong>}
            {r.site.labour.map((row) => (
              <div key={row.day}>
                {fullDate(row.day)} ·{" "}
                <progress
                  value={row.actual}
                  max={Math.max(row.actual, row.committed, 1)}
                />{" "}
                {row.actual} / {row.committed}{" "}
                {row.shortfall && <strong>{t("Shortfall")}</strong>}
              </div>
            ))}
            <div>
              {t("Open NCRs")} · {r.site.openNcrs?.length ?? "—"}{" "}
              {r.site.ncrsBySeverity.map(({ severity, references, days }) => (
                <div key={severity ?? ""}>
                  {t(severities[severity] ?? severity ?? "Severity unrecorded")} · {references.length} ·{" "}
                  {references
                    .map((x, i) => x + (days?.[i] == null ? "" : ` (${days[i]} ${t(days[i] === 1 ? "day" : "days")})`))
                    .join(", ")}
                </div>
              ))}
            </div>
            <div>
              {t("Safety observations")} · {r.site.safety ?? "—"} ·{" "}
              {t("Safety penalties")} {r.safetyPenalties}
            </div>
            <HindranceRows register={r.site.hindrances} t={t} />
            {r.site.showHindrance && r.site.hindranceDays == null && !r.site.hindrances?.rows.length && <div>{t("No hindrance records yet")}</div>}
            {r.site.hindranceDays != null && (
              <div>
                {t("Hindrance days")} · {r.site.hindranceDays}
              </div>
            )}
          </section>
          {hasPath("/ctr/sub-bills") && <ClientBills projectId={projectId} t={t} firm={f.id}/>}
          {r.budget && (
            <section className="panel padBox">
              <h2>{t("Budget comparison")}</h2>
              <BudgetComparisonTable {...r.budget} t={t} select={undefined} />
            </section>
          )}
          <section className="panel padBox">
            <h2>{t("Monthly rating")}</h2>
            {r.canRate && <Assessment reload={reload} r={r} t={t} />}
            {ratings.map((x) => (
              <div key={x.id}>
                {x.period} <progress value={x.score} max="100" /> {x.score} ·{" "}
                {x.band}
                <DeskSection title={t("Rating breakdown")} icon={SectionStar} initial={false}>
                  {Object.entries(x.weights).map(([key, weight]) => (
                    <div key={key}>
                      {t(key)} · {x.components[key]} × {weight}%
                    </div>
                  ))}
                  {x.reason && (
                    <p>
                      {t("Correction reason")} · {x.reason}
                    </p>
                  )}
                </DeskSection>
                {x.components.evidence && (
                  <div>
                    {t("Certified")} {percent(x.components.evidence.certified)}{" "}
                    · {t("Plan")} {percent(x.components.evidence.planned)} ·{" "}
                    {t("Hindrance days")} {x.components.evidence.excludedDays}
                  </div>
                )}
                {x.remarks.map((note, i) => (
                  <p key={i}>{note.remark}</p>
                ))}
                {r.canRemark && (
                  <Assessment reload={reload} r={r} rating={x.id} t={t} />
                )}
              </div>
            ))}
          </section>
          <section className="panel padBox">
            <h2>{t("Activity")}</h2>
            {r.activity.map((d) => (
              <div key={d.id}>
                {fullDate(d.day)} · {d.reference} · {t(d.state)} · {d.by}{" "}
                {d.changedSinceYesterday && (
                  <strong>{t("Changed since yesterday")}</strong>
                )}
              </div>
            ))}
          </section>
          <div className="subActions">
            {[
              ["/ctr/work-orders/new", "New work order"],
              ["/ctr/measurements/new", "New measurement"],
              ["/ctr/sub-bills/new", "New bill"],
              ["/ctr/sub-statements", "Statement"],
            ]
              .filter(([path]) => hasPath(path))
              .map(([path, label]) => (
                <button
                  key={path}
                  onClick={() =>
                    go(path, "All", "", projectId, { subcontractorId: f.id })
                  }
                >
                  {t(label)}
                </button>
              ))}
            {b && <Exports t={t} projectId={projectId} id={f.id} />}
            <button onClick={() => show(!compare)}>
              {t("Compare with others")}
            </button>
            <button
              onClick={() =>
                go("/ctr/subcontractors/" + f.id, "All", "", projectId)
              }
            >
              {t("Registration")}
            </button>
          </div>
          {compare && <Compare {...{ projectId, f, t }} />}
        </>
      )}
    </article>
  );
}
function Compare({ projectId, f, t }) {
  const [picked, set] = useState([]);
  const list = useServerData(true, "ctr/subcontractors", "", { projectId });
  const { data, error } = useServerData(
    !!picked.length,
    "ctr/subcontractors/compare",
    "",
    { projectId, ids: [f.id, ...picked].join(",") },
  );
  return (
    <section className="panel padBox">
      {list.data?.rows
        .filter(
          (x) => x.id !== f.id && x.trades.some((v) => f.trades.includes(v)),
        )
        .map((x) => (
          <button
            key={x.id}
            aria-pressed={picked.includes(x.id)}
            disabled={picked.length === 3 && !picked.includes(x.id)}
            onClick={() =>
              set(
                picked.includes(x.id)
                  ? picked.filter((id) => id !== x.id)
                  : [...picked, x.id],
              )
            }
          >
            {x.name}
          </button>
        ))}
      {(error || list.error) && <p role="alert">{t("Unable to compare")}</p>}
      {picked.length > 0 && (
        <div className="subFigures">
          {data?.rows.map((x) => (
            <div key={x.firm.id}>
              <strong>{x.firm.name}</strong>
              <div>
                {t("Rating")} ·{" "}
                {x.ratings[0]
                  ? x.ratings[0].score +
                    " · " +
                    x.ratings[0].band +
                    " · " +
                    x.ratings[0].period
                  : "—"}
              </div>
              <div>
                {x.orders.length} {t("Work orders")}{" "}
                {x.balances && cash(x.balances.value)}
              </div>
              <div>
                {t("Registration")} · {t(x.firm.state)}{" "}
                {x.firm.validTo && fullDate(x.firm.validTo)}
              </div>
              <div>
                {x.firm.missing} {t("missing")} · {x.firm.expired}{" "}
                {t("expired")} · {x.firm.due} {t("expiring")}
              </div>
              {x.firm.hold && (
                <div className="scrDanger">
                  {t("Payment on hold")} · {x.firm.hold}
                </div>
              )}
              {x.site.labour.slice(0, 1).map((l) => (
                <div key={l.day}>
                  {t("Labour")} · {l.actual} / {l.committed} · {fullDate(l.day)}{" "}
                  {l.shortfall && t("Shortfall")}
                </div>
              ))}
              {x.rates?.map((rate, i) => (
                <div key={i}>
                  {rate.item} · {cash(rate.ratePaise)} / {rate.unit} ·{" "}
                  {fullDate(rate.validTo)}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
function Assessment({ r, rating = "", t, reload }) {
  const [period, select] = useState("");
  const [notice, inform] = useState("");
  const draft = r.assessments?.find((x) => x.period === period);

  const [error, fail] = useState(""),
    [busy, setBusy] = useState(false);
  const fields = ["progress", "quality", "safety", "compliance"];
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const values = Object.fromEntries(new FormData(e.currentTarget));
    const action = e.nativeEvent.submitter?.value;
    fail("");
    inform("");
    const projectId = r.projectId;
    try {
      const entry = {
        subcontractorId: r.firm.id,
        ...Object.fromEntries(
          fields
            .filter((k) => values[k] !== "")
            .map((k) => [k, Number(values[k])]),
        ),
      };
      const post = (path, body) =>
        api("ctr/sub-ratings/" + path, { method: "POST", body });
      if (rating) {
        await post(rating + "/remarks", { projectId, remark: values.remark });
        inform(t("Remark saved"));
      } else if (action === "stage") {
        await post("assessments", { projectId, period, ...entry });
        inform(t("Assessment saved"));
      } else if (action === "batch") {
        const result = await post("run", { projectId, period });
        inform(
          [
            t("Rated") + " " + result.rows.length,
            t("Already rated") + " " + result.alreadyRated.length,
            ...result.pending.map(
              (x) =>
                x.reference +
                " · " +
                t(
                  x.missing === "progress"
                    ? "Progress required"
                    : "Assessment required",
                ),
            ),
          ].join(" · "),
        );
      } else {
        await post("run", {
          projectId,
          period,
          reason: values.reason,
          entries: [entry],
        });
        inform(t("Rating saved"));
      }
      reload();
      setBusy(false);
    } catch (err) {
      fail(err.message);
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>{t(rating ? "Add remark" : "Run rating")}</summary>
      <form className="stack" onSubmit={save}>
        {rating ? (
          <textarea
            name="remark"
            aria-label={t("Remark")}
            required
            maxLength={1000}
          />
        ) : (
          <>
            <label>
              {t("Month")}
              <input
                type="month"
                name="period"
                value={period}
                onChange={(e) => {
                  select(e.target.value);
                  inform("");
                  fail("");
                }}
                required
              />
              {draft && <small>{t("Assessment saved")}</small>}
            </label>
            <div className="subFigures">
              {fields.map((k) => (
                <label key={k}>
                  {t(k)}
                  <input
                    key={period + k}
                    defaultValue={draft?.[k] ?? ""}
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    name={k}
                    placeholder={k === "progress" ? t("Automatic") : undefined}
                    required={k !== "progress"}
                  />
                </label>
              ))}
            </div>
            <label>
              {t("Correction reason")}
              <input name="reason" />
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <div className="subActions">
          <button disabled={busy}>
            {t(rating ? "Save" : "Rate this firm")}
          </button>
          {!rating && (
            <>
              <button disabled={busy} value="stage">
                {t("Save assessment")}
              </button>
              <button disabled={busy || !period} value="batch" formNoValidate>
                {t("Run saved assessments")} · {r.projectId}
              </button>
            </>
          )}
        </div>
      </form>
    </details>
  );
}
function Exports({ projectId, id, t }) {
  const [error, fail] = useState("");
  async function download(format) {
    fail("");
    try {
      const { blob } = await paperFile(
        "ctr/subcontractors/" + id + "/dashboard",
        { projectId, format },
      );
      saveBlob(blob, "subcontractor-" + projectId + "." + format);
    } catch (err) {
      fail(err.message);
    }
  }
  return (
    <div>
      <button onClick={() => download("pdf")}>{t("PDF")}</button>{" "}
      <button onClick={() => download("xlsx")}>{t("Excel")}</button>
      {error && <div role="alert">{error}</div>}
    </div>
  );
}
