import { DeskSection } from "../../platform/workdesk/DeskParts";
import { Calculator as SectionCalculator, Columns2 as SectionColumns2 } from "lucide-react";
import {ProofStrip} from "./MaterialAccount";
import { useState } from "react";
import { orderPath } from "../../../shared/workOrders";
import { budgetWords } from "../../../shared/subcontracts";
import { useServerData } from "../../platform/shell/useNavigation";
import { money, pct, stateText } from "./OrderList";
import { qty } from "./MeasurementEntry";
import { Comparison } from "./BillComparison";

export function Totals({ f, t, b, dates }) {
  return (
    <section className="panel padBox jmsStack">
      <div className="raTotals">
        {[
          [t("Gross"), money(f.gross)],
          [t("Additions"), money(f.adds)],
          [t("Deductions"), money(f.cuts)],
          [t("Net payable"), money(f.net)],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      {f.carry > 0 && (
        <b className="jmsWarning">
          {t("Brought forward")} · {money(f.carry)}
        </b>
      )}
      {f.release && (
        <div className="jmsSplit">
          <span>
            {t("Retention held")} · {t("Due date")} {dates(f.release.dueOn)}
          </span>
          <b>{money(f.release.heldPaise)}</b>
        </div>
      )}
      {b && (
        <div className="jmsSplit">
          <b>
            {t("Due date")} · {dates(b.due)}
          </b>
          {b.msme && (
            <span>
              {t("MSME")} · {dates(b.msme)}
            </span>
          )}
          <span>
            {t(b.posting)} {b.paid > 0 && money(b.paid)}
          </span>
        </div>
      )}
      {b?.hold && (
        <strong className="jmsWarning">
          {t("Payment on hold")} · {t(b.hold)}
        </strong>
      )}
    </section>
  );
}
export function Abstract({ f, t }) {
  return (
    <section className="panel padBox jmsStack">
      <h2>{t("Abstract")}</h2>
      {f.items.map((l) => (
        <div className="raLine jmsStack" key={l.id}>
          <div className="jmsSplit">
            <b>{l.description}</b>
            <span>
              {t("Rate")} · {money(l.rate)}
            </span>
          </div>
          <small>
            {t("BOQ item")} {l.code} · {t("WBS")} {l.wbs}
          </small>
          {[
            [t("Previous"), l.previous, l.previousAmount],
            [t("This bill"), l.quantity, l.amount],
            [t("Cumulative"), l.cumulative, l.cumulativeAmount],
          ].map(([k, q, a]) => (
            <div key={k} className="jmsSplit">
              <span>{k}</span>
              {qty(q, l.unit)}
              <b>{money(a)}</b>
            </div>
          ))}
          <strong className={l.blocked ? "jmsWarning" : ""}>{t(l.word)}</strong>
          <DeskSection title={t("Budget comparison")} icon={SectionCalculator} initial={false}>
            {[
              [t("Budget"), l.budget],
              [t("Work order value"), l.contractAmount],
              [t("Billed before"), l.previousAmount],
              [t("This bill"), l.amount],
              [t("Billed after"), l.cumulativeAmount],
              [t("Balance to bill"), l.balance],
            ].map(([label, v]) => (
              <div className="jmsSplit" key={label}>
                {label}
                <b>{money(v)}</b>
              </div>
            ))}
            <div className="jmsSplit">
              {t("Used")} {pct(l.usedBp / 100)}
              <b>{t(budgetWords[l.budgetWord] || "—")}</b>
            </div>
          </DeskSection>
          {l.comparison && (
            <DeskSection title={t("Client vs subcontract")} icon={SectionColumns2} initial={false}>
              <Comparison c={l.comparison} t={t} />
            </DeskSection>
          )}
        </div>
      ))}
      <div className="jmsSplit raNet">
        <b>{t("Gross")}</b>
        {money(f.previousGross)} · {money(f.gross)} · {money(f.cumulativeGross)}
      </div>
      {f.variation && (
        <div className="jmsSplit">
          {t("Price variation")}
          <b>{money(f.variation.amountPaise)}</b>
        </div>
      )}
    </section>
  );
}
function Proof({ b, x, t, dates }) {
  const { data, error } = useServerData(
    !!b && !!x.sourceId,
    "ctr/sub-bills/" + b?.id + "/sources/" + x.sourceId,
  );
  return (
    <div className="jmsStack">
      {error && t(error.message)}
      {x.note && <span>{x.note}</span>}
      {x.proof?.map((l, i) => (
        <span key={i}>
          {l.name} · {qty(l.excess_milli, l.unit)} × {money(l.rate_paise)}
        </span>
      ))}
      {x.code==="MATERIAL"&&x.source?.startsWith("SMR-")&&<a className="jmsDownload" href={"#/ctr/material-recons/"+x.sourceId}>{x.source}</a>}
      {data?.slips.map((l, i) => (
        <details key={i}>
          <summary>
            {l.reference} · {dates(l.day)}
          </summary>
          {qty(l.quantity, l.unit)} × {money(l.rate)}
          <ProofStrip path={"inv/issues/"+l.id} t={t}/>
          {l.returnId&&<ProofStrip path={"inv/returns/"+l.returnId} t={t}/>}
          <small>
            {t("Goods receipt")} · {l.receipt || "—"} · {t("Returned")}{" "}
            {qty(l.returned || 0, l.unit)} {l.returnNote}
          </small>
        </details>
      ))}
      {data?.files.map((l) => (
        <a
          key={l.id}
          className="jmsDownload"
          href={l.url}
          target="_blank"
          rel="noreferrer"
        >
          {l.name}
        </a>
      ))}
    </div>
  );
}
export function Adjustments({ f, t, b, go, dates, taxOnly = false }) {
  const [opened, set] = useState(-1);
  return (
    <section className="panel padBox jmsStack">
      <h2>{t(taxOnly ? "Tax" : "Deductions and additions")}</h2>
      {f.rows.map((x, i) =>
        taxOnly && !x.tax ? null : (
          <div key={i} className="raLine">
            <div className="jmsSplit">
              <b>
                {t(x.name)} {x.rateBp != null && pct(x.rateBp / 100)}
              </b>
              <strong>
                {x.kind === "ADD" ? "+" : "−"} {money(x.amount)}
              </strong>
            </div>
            <div className="jmsSplit">
              {x.code === "CARRY" ? (
                <button
                  onClick={() =>
                    go("/ctr/sub-bills", "All", x.sourceId, f.input.projectId)
                  }
                >
                  {x.source}
                </button>
              ) : !x.tax && !x.sourceId && x.code !== "OTHER" ? (
                <button
                  onClick={() =>
                    go(orderPath, "All", f.input.workOrderId, f.input.projectId)
                  }
                >
                  {x.source}
                </button>
              ) : (
                <button
                  aria-expanded={opened === i}
                  onClick={() => set(opened === i ? -1 : i)}
                >
                  {t(x.source)}
                </button>
              )}
              <small>
                {t("Previous")} · {money(x.previous)} · {t("Cumulative")} ·{" "}
                {money(x.cumulative)}
              </small>
            </div>
            {x.left != null && (
              <small>
                {t("Advance left")} · {money(x.left)}
              </small>
            )}
            {x.tax && (
              <small>
                {t(x.level)} · {t(x.adviser)}
              </small>
            )}
            {opened === i &&
              (x.tax ? (
                <b>
                  {t("Taxable value")} · {money(x.base)} {x.note && t(x.note)}
                </b>
              ) : x.code === "OTHER" ? (
                <b>{x.source}</b>
              ) : (
                <Proof {...{ b, x, t, dates }} />
              ))}
          </div>
        ),
      )}
      {f.gstNote && <b>{t(f.gstNote)}</b>}
      {f.rcm > 0 && (
        <b>
          {t("Reverse charge")} · {money(f.rcm)}
        </b>
      )}
      <div className="jmsSplit raNet">
        {t("Net payable")}
        <strong>{money(f.net)}</strong>
      </div>
    </section>
  );
}
export const figures = {
  taxable: "Taxable value",
  cgst: "CGST",
  sgst: "SGST",
  igst: "IGST",
};
export function Invoice({ f, b, t, dates }) {
  const v = f.input.invoice;
  return (
    <section className="panel padBox jmsStack">
      <h2>{t("Invoice check")}</h2>
      <div className="jmsSplit">
        <b>{v?.number || "—"}</b>
        {dates(v?.date)}
        {b?.invoiceUrl && (
          <a className="jmsDownload" href={b.invoiceUrl}>
            {t("Invoice")}
          </a>
        )}
      </div>
      {f.comparison.map((x) => (
        <div key={x.key} className={"raLine " + (x.open ? "jmsWarning" : "")}>
          <div className="jmsSplit">
            <strong>{t(figures[x.key])}</strong>
            {x.difference === 0
              ? t("Same")
              : t("Difference") + " · " + money(x.difference)}
          </div>
          <small>
            {t("Invoice")} {money(x.theirs)} · {t("This bill")} {money(x.ours)}
          </small>
        </div>
      ))}
      {f.acceptance && (
        <b>
          {f.acceptance.by} · {f.acceptance.reason}
        </b>
      )}
    </section>
  );
}
export function Protocol({ p, t, dates, history }) {
  if (!p) return <p>{t("Draft")}</p>;
  return (
    <section className="panel padBox jmsStack">
      <h2>
        {t(history ? "History" : "Protocol")} · {t("Cycle")} {p.cycle}
      </h2>
      <b>{p.generatedBy.name}</b>
      {history
        ? p.history.map((h, i) => (
            <div key={i} className="raLine">
              {t("Cycle")} {h.cycle} · {h.by} · {t(h.action)} · {dates(h.at)}
              <small>{h.remark}</small>
            </div>
          ))
        : p.steps.map((s, i) => (
            <div className="raLine" key={i}>
              <div className="jmsSplit">
                <b>{t(s.label || s.role)}</b>
                {t(stateText(s.state))}
              </div>
              <small>
                {s.by || s.names?.join(", ")} {s.at && dates(s.at)}{" "}
                {s.reason && t(s.reason)}
              </small>
            </div>
          ))}
    </section>
  );
}
