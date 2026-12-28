import { DeskSection } from "../../platform/workdesk/DeskParts";
import { Calculator as SectionCalculator, CalendarDays as SectionCalendarDays } from "lucide-react";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import {useWords} from "../../platform/LanguagePicker.jsx";
import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { reportDocument } from "../../platform/print/reportDocument";
import { cashFlow, profiles } from "./cashFlow";
import { currency as money } from "./home/homeConfig";
import { Facts, Table } from "./Components";
import { Pending } from "./common";
import { todayIST } from "../../../shared/today.js";
const fields = {
  planned: "Planned cost",
  paid: "Cost paid",
  billed: "Billed",
  received: "Money in",
  net: "Net",
  cumulative: "Cumulative",
  actual: "Actual receipts",
  actualPaid: "Actual payments",
};
const cashLabel = (word, label) => word(label === "Net" ? "Net cash" : label);
function Chart({ rows }) {
  const word = useWords();
  const high = Math.max(
    1,
    ...rows.flatMap((r) => [r.paid, r.received, r.cumulative]),
  );
  const low = Math.min(0, ...rows.map((r) => r.cumulative));
  const actualHigh = Math.max(
    0,
    ...rows.flatMap((r) => [r.actual || 0, r.actualPaid || 0]),
  );
  const y = (v) => 8 + (145 * (high - v)) / (high - low);
  const actualY = (v) => 224 - (45 * v) / (actualHigh || 1);
  return (
    <figure className="budChart">
      <svg
        viewBox={"0 0 " + rows.length * 14 + (actualHigh ? " 235" : " 163")}
        role="img"
        aria-label={word("Cost paid, money in and cumulative cash")}
      >
        <path d={"M0 " + y(0) + "h" + rows.length * 14} stroke="currentColor" />
        {rows.map((r, i) => (
          <g key={r.month}>
            <title>
              {r.month} · {money(r.cumulative)}
            </title>
            {[r.paid, r.received].map((v, j) => (
              <rect
                key={j}
                x={i * 14 + 5 * j}
                y={Math.min(y(0), y(v))}
                height={Math.abs(y(0) - y(v))}
                width="5"
                fill={j ? "var(--good)" : "var(--brand-primary)"}
              />
            ))}
            {r.actual != null && (
              <circle
                cx={i * 14 + 10}
                cy={actualY(r.actual)}
                r="3"
                fill="var(--caution)"
              />
            )}
            {r.actualPaid != null && (
              <circle
                cx={i * 14 + 3}
                cy={actualY(r.actualPaid)}
                r="3"
                fill="var(--error)"
              />
            )}
          </g>
        ))}
        {actualHigh > 0 && (
          <path
            d={"M0 166h" + rows.length * 14}
            stroke="currentColor"
            opacity="0.25"
          />
        )}
        <polyline
          fill="none"
          stroke="var(--text-link)"
          strokeWidth="2"
          points={rows
            .map((r, i) => i * 14 + 5 + "," + y(r.cumulative))
            .join(" ")}
        />
      </svg>
      <figcaption>
        {word("Cost paid ·")} <span className="above">{word("Money in")}</span> {word("· Line shows cumulative cash.")} {rows[0].month} – {rows.at(-1).month} {word("· Plan peak")}{" "}
        {money(high)}
        {actualHigh > 0 && (
          <p>
            {word("Lower chart · Actual receipts (amber) and payments (red) · Peak")}{" "}
            {money(actualHigh)}
          </p>
        )}
      </figcaption>
    </figure>
  );
}
function Phase({ data, d, ctx }) {
  const word = useWords();
  const [profile, set] = useState("SCURVE"),
    [line, select] = useState("");
  const can = d.state === "DRAFT" && d.canSubmit && d.rights["budget.edit"];
  const months = data.months,
    max = Math.max(...months.map((x) => x.amount), 1);
  const begin = d.details.start.slice(0, 7),
    end = d.details.end.slice(0, 7);
  return (
    <section className="panel padBox stack">
      <h2>{word("Phasing")}</h2>
      <p>
        {data.reconciled
          ? "✓ Phasing adds up to the budget"
          : "Unphased lines · " + data.unphasedLines.join(", ")}
      </p>
      <div className="budMonths">
        {months.map((m) => (
          <div key={m.month}>
            <b>{m.month}</b>
            <progress value={m.amount} max={max} />
            {money(m.amount)}
          </div>
        ))}
      </div>
      {can && (
        <>
          <form
            className="fields"
            onSubmit={(e) => {
              e.preventDefault();
              ctx.write("budgets/" + d.id + "/phasing/generate", {
                ...Object.fromEntries(new FormData(e.currentTarget)),
                profile,
              });
            }}
          >
            <DeskTabs>
              {Object.entries(profiles).map(([k, v]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={profile === k}
                  onClick={() => set(k)}
                >
                  <svg width="50" height="24" viewBox="0 0 50 24">
                    <path
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      d={
                        {
                          EVEN: "M1 23L49 1",
                          FRONT: "M1 23Q5 1 49 1",
                          BACK: "M1 23Q45 23 49 1",
                          SCURVE: "M1 23C35 23 15 1 49 1",
                        }[k]
                      }
                    />
                  </svg>
                  {v}
                </button>
              ))}
            </DeskTabs>
            <label>
              {word("From")}
              <input
                type="month"
                name="from"
                min={begin}
                max={end}
                defaultValue={begin}
              />
            </label>
            <label>
              {word("To")}
              <input
                type="month"
                name="to"
                min={begin}
                max={end}
                defaultValue={end}
              />
            </label>
            <button className="primary">{word("Phase all lines")}</button>
          </form>
          {months.length > 0 && (
            <DeskSection title={word("Phase one line")} icon={SectionCalendarDays} initial={false}>
              <select
                aria-label={word("Budget line")}
                value={line}
                onChange={(e) => select(e.target.value)}
              >
                <option value="">{word("Select line")}</option>
                {d.margin.lines.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.resource} · {money(l.amount_paise)}
                  </option>
                ))}
              </select>
              {line && (
                <form
                  className="fields"
                  key={line}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    ctx.write(
                      "lines/" + line + "/phasing",
                      {
                        months: months.map((r) => ({
                          month: r.month,
                          amount: Math.round(Number(f.get(r.month)) * 100),
                        })),
                        from: months[0].month,
                        to: months.at(-1).month,
                      },
                      ctx.retry,
                      "PUT",
                    );
                  }}
                >
                  {months.map((r) => (
                    <label key={r.month}>
                      {r.month}
                      <input
                        type="number"
                        min="0"
                        step=".01"
                        name={r.month}
                        defaultValue={r.items[line] / 100}
                      />
                    </label>
                  ))}
                  <button>{word("Save monthly amounts")}</button>
                </form>
              )}
            </DeskSection>
          )}
        </>
      )}
      {can && ctx.hasPath("/plan/home") && (
        <button
          onClick={() =>
            ctx.write("budgets/" + d.id + "/phasing/generate", {
              method: "FROM_SCHEDULE",
              version: d.version,
            })
          }
        >
          {word("Phase from approved schedule")}
        </button>
      )}
    </section>
  );
}
export function Cash({ d, ctx, tab }) {
  const word = useWords();
  const phase = tab === "Phasing",
    path = "bud/budgets/" + d.id + "/";
  const { data, error } = useServerData(
    true,
    path + (phase ? "phasing" : "cashflow"),
    d.projectId,
  );
  const [options, set] = useState({
      gst: false,
      delay: false,
      extend: false,
      noAdvance: false,
      same: undefined,
    }),
    [index, move] = useState(null);
  if (!data) return <Pending error={error} t={ctx.t} retry={ctx.retry} />;
  if (phase) return <Phase {...{ d, ctx, data }} />;
  if (!data.plan) return <p>{word("Phase the budget first")}</p>;
  const plan = cashFlow(data.input, options),
    rows = plan.rows;
  const i = Math.min(
      index ??
        Math.max(
          0,
          rows.findIndex((r) => r.month === todayIST().slice(0, 7)),
        ),
      rows.length - 1,
    ),
    r = rows[i];
  const report = () =>
    reportDocument({
      key: "bud-dashboard",
      chain: "projects",
      company: { name: ctx.actor.companyName },
      title: "Cash flow plan · " + d.reference,
      period: rows[0].month + " – " + rows.at(-1).month,
      project: d.projectId,
      filters: JSON.stringify(options),
      user: ctx.actor,
      approved: false,
      columns: [
        { key: "month", label: "Month", width: 12 },
        ...Object.entries(fields).map(([key, label]) => ({
          key,
          label,
          width: 11,
          type: "money",
        })),
      ],
      rows: rows.map((x) => ({
        month: x.month,
        ...Object.fromEntries(
          Object.keys(fields).map((k) => [k, x[k] == null ? null : x[k] / 100]),
        ),
      })),
      notes: "Planning scenario in rupees",
    });
  return (
    <section className="panel padBox stack">
      <h2>{word("Cash flow")}</h2>
      <Facts
        values={{
          "Cost out": plan.out,
          "Money in": plan.income,
          "Lowest cumulative":
            money(plan.lowest.cumulative) + " · " + plan.lowest.month,
          "Back above zero": plan.positive || "—",
          Retention: plan.retention,
          "Advance still to recover": plan.remaining,
        }}
      />
      <p>
        {word("Client payment terms ·")} {data.input.terms.days} {word("days.")}
        {data.input.parts.some(
          (p) =>
            !p.boq && p.events.reduce((sum, e) => sum + e.amount, 0) < p.amount,
        ) && " Undated billing follows phased costs."}
        {(options.gst ||
          options.delay ||
          options.extend ||
          options.noAdvance) &&
          " Scenario receipts are recalculated from contract terms."}
      </p>
      <Chart rows={rows} />
      {d.state === "DRAFT" && d.canSubmit && d.rights["budget.edit"] && (
        <details>
          <summary>{word("Draft payment terms and billing")}</summary>
          {data.input.lags.map((l) => (
            <p key={l.resource_type}>
              {l.resource_type} · {l.term} · {l.days} {word("days")}
            </p>
          ))}
          <form
            className="fields"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              ctx.write(
                "budgets/" + d.id + "/payment-lags",
                {
                  type: f.get("type"),
                  term: f.get("term"),
                  days: Number(f.get("days")),
                },
                ctx.retry,
                "PUT",
              );
            }}
          >
            <label>
              {word("Resource type")}
              <select name="type">
                {[...new Set(data.input.lines.map((l) => l.type))].map((t) => (
                  <option key={String(t)}>{String(t)}</option>
                ))}
              </select>
            </label>
            <label>
              {word("Vendor terms")}
              <input required name="term" defaultValue="STANDARD" />
            </label>
            <label>
              {word("Days to pay")}
              <input required name="days" type="number" min="0" max="365" />
            </label>
            <button>{word("Save payment lag")}</button>
          </form>
          <form
            className="fields"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              ctx.write(
                "budgets/" + d.id + "/billing-plan",
                {
                  rows: data.plan.rows.map(({ month }) => ({
                    month,
                    billed: Math.round(Number(f.get(month + "b")) * 100),
                    received: Math.round(Number(f.get(month + "r")) * 100),
                  })),
                },
                ctx.retry,
                "PUT",
              );
            }}
          >
            <p className="wide">
              {word("Baseline amounts in rupees. Phasing all lines again replaces this plan.")}
            </p>
            {data.plan.rows.map((x) => (
              <div key={x.month} className="budSelects wide">
                <label>
                  {x.month} {word("billed")}
                  <input
                    name={x.month + "b"}
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    defaultValue={x.billed / 100}
                  />
                </label>
                <label>
                  {x.month} {word("received")}
                  <input
                    name={x.month + "r"}
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    defaultValue={x.received / 100}
                  />
                </label>
              </div>
            ))}
            <button>{word("Save billing plan")}</button>
          </form>
        </details>
      )}
      <DeskTabs>
        {Object.entries({
          gst: "With GST",
          delay: "Client pays 30 days later",
          extend: "Work spread over 2 more months",
          noAdvance: "No advance",
        }).map(([key, v]) => (
          <button
            key={key}
            aria-pressed={options[key]}
            onClick={() => set({ ...options, [key]: !options[key] })}
          >
            {word(v)}
          </button>
        ))}
      </DeskTabs>
      <label>
        {word("Payment lag")}
        <select
          value={options.same ?? ""}
          onChange={(e) =>
            set({
              ...options,
              same: e.target.value ? Number(e.target.value) : undefined,
            })
          }
        >
          <option value="">{word("By resource")}</option>
          <option value="40">{word("40% same month, 60% next month")}</option>
          <option value="0">{word("All next month")}</option>
          <option value="100">{word("All this month")}</option>
        </select>
      </label>
      <p>
        {word("Baseline low ·")} {money(data.plan.lowest.cumulative)} ·{" "}
        {data.plan.lowest.month}
      </p>
      <div className="budWide">
        <Table
          heads={[word("Month"), ...Object.values(fields).map((label) => cashLabel(word, label))]}
          rows={rows.map((x, j) => [
            <button key={x.month} onClick={() => move(j)}>
              {x.month}
            </button>,
            ...Object.keys(fields).map((k) => money(x[k])),
          ])}
        />
      </div>
      <div className="chips">
        <button disabled={!i} onClick={() => move(i - 1)}>
          {word("Previous")}
        </button>
        <b>{r.month}</b>
        <button disabled={i === rows.length - 1} onClick={() => move(i + 1)}>
          {word("Next")}
        </button>
      </div>
      <Facts
        values={{
          ...Object.fromEntries(
            Object.entries(fields).map(([k, label]) => [cashLabel(word, label), money(r[k])]),
          ),
          ...(options.gst ? { [word("GST paid")]: r.gstPaid, [word("GST TDS")]: r.tds } : {}),
        }}
      />
      <DeskSection title={word("Monthly cost lines")} icon={SectionCalculator} initial={false}>
        {r.items.map((l, j) => (
          <p key={j}>
            {l.name} · {money(l.amount)}
          </p>
        ))}
      </DeskSection>
      <DownloadButtons
        report={report}
        formats={[
          ...(d.rights["budget.print"] ? ["pdf"] : []),
          ...(d.rights["budget.export"] ? ["xlsx"] : []),
        ]}
      />
    </section>
  );
}
