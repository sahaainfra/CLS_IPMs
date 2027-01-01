import { useState } from "react";
import { ageBuckets } from "../../../../shared/billHome";
import { cash } from "../../../../shared/rupees";
import { shortMoney } from "../../../platform/workdesk/HomeWidgets";
// The plan is a quiet line of grey, the three facts have their own colours. Each
// chart has one scale, its words beside it, and its figures in a table.
const series = [
    ["planPaise", "Billing plan"],
    ["billedPaise", "Billed"],
    ["certifiedPaise", "Certified"],
    ["receivedPaise", "Received"],
  ],
  lines = [
    ["planTotalPaise", "Billing plan"],
    ["billedTotalPaise", "Billed"],
  ],
  monthName = (month, year = false) =>
    new Date(month + "-01").toLocaleDateString("en-GB", {
      month: "short",
      ...(year && { year: "2-digit" }),
      timeZone: "UTC",
    });
const Legend = ({ rows, t }) => (
  <ul className="billLegend">
    {rows.map(([key, label]) => (
      <li key={key} data-series={key}>
        {t(label)}
      </li>
    ))}
  </ul>
);
const wide = 600,
  high = 120;
export function Months({ months, t }) {
  const [table, show] = useState(false),
    top = Math.max(1, ...months.flatMap((m) => series.map(([k]) => m[k] ?? 0))),
    peak = Math.max(1, ...months.flatMap((m) => lines.map(([k]) => m[k] ?? 0))),
    slot = wide / months.length,
    bar = (slot - 8) / 4,
    x = (i) => slot * i + slot / 2;
  return (
    <div className="billCharts">
      <figure>
        <figcaption>
          <b>{t("Month by month")}</b>
          <small>{t("the highest bar is {amount}", { amount: shortMoney(top) })}</small>
        </figcaption>
        <Legend rows={series} t={t} />
        <svg viewBox={`0 0 ${wide} ${high}`} preserveAspectRatio="none" role="img" aria-label={t("Billing plan, billed, certified and received in each month")}>
          {months.map((m, i) =>
            series.map(([key, label], n) => {
              const h = ((m[key] ?? 0) / top) * (high - 2);
              return (
                <rect key={m.month + key} data-series={key} x={slot * i + 4 + bar * n} y={high - h} width={bar - 1.5} height={h}>
                  <title>{monthName(m.month, true) + " · " + t(label) + " · " + (m[key] == null ? "—" : cash(m[key]))}</title>
                </rect>
              );
            }),
          )}
        </svg>
        <Axis months={months} />
      </figure>
      <figure>
        <figcaption>
          <b>{t("Added up")}</b>
          <small>{t("the top is {amount}", { amount: shortMoney(peak) })}</small>
        </figcaption>
        <Legend rows={lines} t={t} />
        <svg viewBox={`0 0 ${wide} ${high}`} preserveAspectRatio="none" role="img" aria-label={t("Billing plan and billed, added up to the end of each month")}>
          {lines.map(([key]) => (
            <polyline
              key={key}
              data-series={key}
              vectorEffect="non-scaling-stroke"
              points={months
                .map((m, i) => (m[key] == null ? null : x(i) + "," + (high - 3 - (m[key] / peak) * (high - 6))))
                .filter(Boolean)
                .join(" ")}
            />
          ))}
        </svg>
        <Axis months={months} />
      </figure>
      <p>{t("Before the first bill on record only the plan is drawn.")}</p>
      <button type="button" className="deskAction" aria-expanded={table} onClick={() => show(!table)}>
        {t("Figures of the months")}
      </button>
      {table && (
        <ul className="billMonths">
          {months.map((m) => (
            <li key={m.month}>
              <b>{monthName(m.month, true)}</b>
              <dl>
                {series.map(([key, label]) => (
                  <div key={key}>
                    <dt>{t(label)}</dt>
                    <dd>{m[key] == null ? "—" : cash(m[key])}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
const Axis = ({ months }) => (
  <div className="billAxis" aria-hidden="true">
    {months.map((m) => (
      <small key={m.month}>{monthName(m.month)}</small>
    ))}
  </div>
);
const Row = ({ label, share, text, late = false, mark = null }) => (
  <li>
    <span>{label}</span>
    <span className="billBar" data-tone={late ? "bad" : undefined}>
      <span style={{ width: Math.min(100, share) + "%" }} />
      {mark !== null && <i style={{ insetInlineStart: Math.min(100, mark) + "%" }} />}
    </span>
    <b>{text}</b>
  </li>
);
export function Ages({ rows, t }) {
  const top = Math.max(1, ...rows.map((r) => r.amountPaise));
  return (
    <ul className="billBars">
      {rows.map((r) => (
        <Row
          key={r.key}
          label={t(ageBuckets[r.key])}
          share={(100 * r.amountPaise) / top}
          text={cash(r.amountPaise)}
          late={r.key !== "NOT_DUE"}
        />
      ))}
    </ul>
  );
}
// Days from the submission to the certification. The mark is what the contract says.
export function CertificationDays({ rows, t }) {
  const top = Math.max(1, ...rows.flatMap((r) => [r.days, r.expected ?? 0]));
  return (
    <ul className="billBars">
      {rows.map((r) => (
        <Row
          key={r.id}
          label={r.reference.split("/").at(-1)}
          share={(100 * r.days) / top}
          mark={r.expected === null ? null : (100 * r.expected) / top}
          late={r.expected !== null && r.days > r.expected}
          text={
            t("{count} days", { count: r.days }) +
            (r.running ? " · " + t("so far") : "")
          }
        />
      ))}
    </ul>
  );
}
