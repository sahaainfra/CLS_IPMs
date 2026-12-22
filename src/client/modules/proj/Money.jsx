import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { Pending, fmtDate } from "../est/common";
import { projectText } from "./labels";
import { cash } from "./Inputs";
import "./projects.css";
import "./commercial.css";
import { ledgers } from "./ledgers";
export function Chart({ rows, t, claim = false }) {
  const keys = claim
    ? ["achievedPaise", "claimedPaise"]
    : ["receivedPaise", "paidPaise"];
  const max = Math.max(1, ...rows.flatMap((r) => keys.map((k) => r[k])));
  const [focus, choose] = useState(rows.length - 1);
  const labels = (
    claim ? ["Achieved", "Claimed"] : ["Received", "Paid out"]
  ).map(t);
  const description = (r) =>
    r.month +
    " · " +
    keys
      .map((k, i) => labels[i] + " " + (r[k] == null ? "—" : cash(r[k])))
      .join(" · ");
  return (
    <div className="stack">
      <div className="cashChart">
        {rows.map((r, i) => (
          <div
            key={r.month}
            title={description(r)}
            className={i === focus ? "chosen" : ""}
          >
            {keys.map((k) => (
              <span key={k} style={{ height: (100 * r[k]) / max + "%" }} />
            ))}
          </div>
        ))}
      </div>
      <div className="cashLegend">
        <span>{labels[0]}</span>
        <span>{labels[1]}</span>
      </div>
      <label>
        {t("Month")}
        <select value={focus} onChange={(e) => choose(+e.target.value)}>
          {rows.map((r, i) => (
            <option key={r.month} value={i}>
              {r.month}
            </option>
          ))}
        </select>
      </label>
      <p>{description(rows[focus])}</p>
    </div>
  );
}
const compact = (n) =>
  "₹" +
  (n / 1e9).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) +
  " Cr";
export function Tiles({ items, t }) {
  return (
    <div className="commercialTiles">
      {items.map(([k, n, word]) => (
        <div key={k}>
          <small>{t(k)}</small>
          <strong>
            {typeof n === "number" ? compact(n) : n || t("No access")}
          </strong>
          {word && <small>{t(word)}</small>}
        </div>
      ))}
    </div>
  );
}
function Account({ r, t, go }) {
  const no = <span className="muted">{t("No access")}</span>,
    s = r.securities;
  const line = (label, n, hint = "", unknown = false) => (
    <div key={label} className="commercialBlock">
      <div className="commercialLine">
        <span>{t(label)}</span>
        <strong>{n == null ? (unknown ? "—" : no) : cash(n)}</strong>
      </div>
      {hint && <small>{t(hint)}</small>}
    </div>
  );
  const card = (title, content) => (
    <article className="panel padBox stack">
      <h2>{t(title)}</h2>
      {content || no}
    </article>
  );
  return (
    <section className="stack commercial moneyBoard">
      <h2>{r.name}</h2>
      <Tiles
        t={t}
        items={[
          ["Received from the client", r.receivedPaise],
          ["Due from the client", r.duePaise],
          ["Paid out", r.paidPaise],
          ["Net cash", r.netPaise, r.word],
        ]}
      />
      <div className="commercialGrid">
        {card(
          "Money in",
          <>
            {line("Contract value", r.contractPaise)}
            {line(
              r.period === "todate" ? "Billed to date" : "Billed",
              r.billedPaise,
              r.billedPct != null ? r.billedPct + " %" : "",
            )}
            {r.billedPaise != null && (
              <>
                <small>
                  {t("Billed")} · {t("Received against bills")}
                </small>
                <div className="commercialBar">
                  <span style={{ width: Math.min(100, r.billedPct) + "%" }}>
                    <span
                      style={{
                        width:
                          Math.min(
                            100,
                            (100 * r.collectedPaise) / (r.billedPaise || 1),
                          ) + "%",
                      }}
                    />
                  </span>
                </div>
              </>
            )}
            {line("Received against bills", r.collectedPaise)}
            {line("Mobilisation advance", r.advance?.receivedPaise)}
            {line("Received from the client", r.receivedPaise)}
            {line("Advance recovered", r.advance?.recoveredPaise)}
            {line("Advance to recover", r.advance?.remainingPaise)}
            {line("Retention held by the client", r.retention?.client)}
            {line("Due from the client", r.duePaise)}
            {r.hint && <small>{t(r.hint)}</small>}
          </>,
        )}
        {card(
          "Money out",
          r.groups && (
            <>
              <div className="commercialBar">
                {r.groups.map((a) => (
                  <span
                    key={a.name}
                    style={{
                      width: (a.amountPaise * 100) / (r.paidPaise || 1) + "%",
                    }}
                  />
                ))}
              </div>
              {r.groups.map((a) =>
                line(a.name, a.amountPaise, a.heads.join(" · ")),
              )}
              {line("Paid out", r.paidPaise)}
              {line("Net cash", r.netPaise, r.word)}
              {r.opening && (
                <small>
                  {t(
                    "Opening payments have no account breakdown. They are included in Other.",
                  )}
                </small>
              )}
              {r.financeHint && <small>{t(r.financeHint)}</small>}
            </>
          ),
        )}
        {card(
          "Securities and money held",
          <>
            {s ? (
              <>
                {s.guarantees
                  ? s.guarantees.map((g) =>
                      line(
                        g.number,
                        g.amount_paise,
                        t("Valid to") + " " + fmtDate(g.valid_to),
                      ),
                    )
                  : no}
                {s.warnings.map((w) => (
                  <p key={w} className="projWarn">
                    {t(w)}
                  </p>
                ))}
                <p>
                  {t("Advance guarantee")} · {s.advanceGuarantee || "—"}
                </p>
                {s.deposit?.value === "Not in contract" ? (
                  <p>
                    {t("Security deposit")} · {t("Not in contract")}
                  </p>
                ) : (
                  <>
                    {line(
                      "Security deposit",
                      s.deposit?.amountPaise,
                      s.deposit?.value?.Percent +
                        " % · " +
                        s.deposit?.value?.Release,
                      true,
                    )}
                    {line("Deducted so far", s.deductedPaise, "", true)}
                  </>
                )}
                {s.withheld.map((m) => (
                  <section key={m.code}>
                    {line(
                      m.code + " · " + t("To withhold"),
                      m.toWithholdPaise,
                      m.release,
                    )}
                    {line("Withheld", m.withheldPaise || null, "", true)}
                    {line("Released", m.releasedPaise || null, "", true)}
                  </section>
                ))}
              </>
            ) : (
              no
            )}
            {line(
              "Retention held by the client",
              r.retention?.client,
              r.retention?.release,
            )}
            {line("Subcontractor retention", r.retention?.subcontractor)}
          </>,
        )}
        {card(
          "Deductions",
          s && (
            <>
              {s.deductions.map((d) =>
                line(
                  d.name + " · " + d.percent + " %",
                  d.amountPaise,
                  "",
                  true,
                ),
              )}
              {line("Minimum interim bill", s.minimumPaise, "", true)}
              <small>{t("Comes with Billing")}</small>
            </>
          ),
        )}
        {card(
          "Received and paid each month",
          r.receivedPaise != null && r.paidPaise != null && (
            <>
              {r.opening && (
                <small>
                  {t("Earlier monthly details are unavailable.")} ·{" "}
                  {fmtDate(r.opening)}
                </small>
              )}
              <Chart rows={r.months} t={t} />
            </>
          ),
        )}
        {card(
          "Project P&L",
          r.pl && (
            <>
              <p>{t(r.pl.hint)}</p>
              {line("Revenue", r.pl.revenuePaise)}
              {line("Cost", r.pl.costPaise)}
              {line("Gross profit", r.pl.grossProfitPaise)}
            </>
          ),
        )}
      </div>
      <div className="cashLinks">
        {ledgers
          .filter((l) => r.links[l[4]])
          .map(([path, label]) => (
            <button key={path} onClick={() => go(path, "All", "", r.projectId)}>
              {t(label)} →
            </button>
          ))}
      </div>
    </section>
  );
}
export function Money({ scope, t, go }) {
  const [period, choose] = useState("todate"),
    [rev, reload] = useState(0);
  const { data, error } = useServerData(
    true,
    "proj/money",
    scope,
    { period },
    String(rev),
  );
  return (
    <>
      {data && (
        <div className="chips">
          <button
            aria-pressed={scope === "all"}
            onClick={() => go("/proj/money", "All", "", "all")}
          >
            {t("All projects")}
          </button>
          {data.rows.map((r) => (
            <button
              key={r.projectId}
              aria-pressed={scope === r.projectId}
              onClick={() => go("/proj/money", "All", "", r.projectId)}
            >
              {r.name}
            </button>
          ))}
        </div>
      )}
      <div className="chips">
        {[
          ["todate", "To date"],
          ["fy", "This financial year"],
          ["month", "This month"],
        ].map(([v, label]) => (
          <button key={v} aria-pressed={period === v} onClick={() => choose(v)}>
            {t(label)}
          </button>
        ))}
      </div>
      {data ? (
        data.rows.map((r) => <Account key={r.projectId} {...{ r, t, go }} />)
      ) : (
        <Pending {...{ error, t }} reload={() => reload(rev + 1)} />
      )}
    </>
  );
}
function Ledger({ scope, page, t, go }) {
  const [rev, reload] = useState(0);
  const { data, error } = useServerData(
    true,
    page[2],
    scope,
    undefined,
    String(rev),
  );
  return (
    <>
      <button onClick={() => go("/proj/money", "All", "", scope)}>
        ← {t("Money in and out")}
      </button>
      {!data ? (
        <Pending {...{ error, t }} reload={() => reload(rev + 1)} />
      ) : page[4] === "pl" ? (
        <article className="panel padBox stack">
          {data.hint && <p>{t(data.hint)}</p>}
          <p>
            {t("Revenue")} · {cash(data.revenuePaise)}
          </p>
          <p>
            {t("Cost")} · {cash(data.costPaise)}
          </p>
          <b>
            {t("Gross profit")} · {cash(data.grossProfitPaise)}
          </b>
        </article>
      ) : data.rows.length ? (
        data.rows.map((r) => (
          <article className="panel padBox stack" key={r.id}>
            <small>
              {r.project_id} · {fmtDate(r.posted_on || r.received_on)}
            </small>
            <b>{r.reference || r.kind}</b>
            <span>{r.account_head || r.basis}</span>
            <strong>{cash(r.amount_paise)}</strong>
          </article>
        ))
      ) : (
        <p>{t("No matching records")}</p>
      )}
    </>
  );
}
export default function ProjMoneyPage({ actor, scope, route, go }) {
  const t = projectText(actor.language),
    page = ledgers.find((l) => l[0] === route.path);
  return (
    <section className="stack projPage">
      <h1>{t(page?.[1] || "Money in and out")}</h1>
      {page ? (
        <Ledger {...{ scope, t, go, page }} />
      ) : (
        <Money {...{ scope, t, go }} />
      )}
    </section>
  );
}
