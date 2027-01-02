// The card of one item: its quantity and its money step by step, and the records that make
// them. It opens over the list and reads; only the part of the contract is said here.
import { useState } from "react";
import { billStates, clientSteps, measurePath } from "../../../../../shared/bill";
import { entryStates } from "../../../../../shared/billBook";
import { itemStates, rateRules } from "../../../../../shared/billDeviation";
import { itemSources } from "../../../../../shared/billBoq";
import { useServerData } from "../../../../platform/shell/useNavigation";
import { Overlay } from "../../../../platform/shell/ShellParts";
import { DrawingRefChips } from "../../../../platform/workdesk/DrawingRefPicker";
import { shortDay } from "../../../site/deskParts";
import { useSend } from "../../../qa/testParts";
import { money, much } from "../../bookParts";
import { Known, Wait } from "../../deviationParts";
import { percent } from "../../deductionParts";
import { DoneBar, ItemState } from "./Boq";
// name, quantity and money of every step from the contract to the payment.
const steps = (d) => [
  ["Contract", d.contractMilli, d.contractPaise],
  ["Executed", d.executedMilli, null],
  ["In the book, approved", d.approvedMilli, null],
  ["In the next bill", d.draftMilli, d.draftPaise],
  ["Billed", d.billedMilli, d.billedPaise],
  ["Certified", d.certifiedMilli, d.certifiedPaise],
  ["Paid in full", d.paidMilli, d.paidPaise],
  ["Balance", d.balanceMilli, d.balancePaise],
];
const Block = ({ title, count = null, children }) => (
  <section className="boqBlock">
    <h3>
      {title}
      {count !== null && <small>{count}</small>}
    </h3>
    {children}
  </section>
);
export function ItemCard({ id, actor, go, close, changed, t }) {
  const [turn, again] = useState(0),
    { data: d, error } = useServerData(true, "bill/boq/items/" + id, "", undefined, String(turn), true);
  return (
    <Overlay title={d ? d.code : t("Item")} close={close} t={t}>
      <div className="boqCard" data-card={d?.code ?? ""}>
        {!d ? (
          <Wait error={error} t={t} />
        ) : (
          <>
            <div className="siteHead">
              <h3>
                {d.name}
                <small>{[d.project, d.partName && t(d.partName)].filter(Boolean).join(" · ")}</small>
              </h3>
              <ItemState i={d} t={t} />
            </div>
            <DoneBar i={d} t={t} />
            <ul className="bookDays boqSteps">
              {steps(d).map(([label, milli, paise]) => (
                <li key={label} data-step={label}>
                  <span>{t(label)}</span>
                  <span className="bookFigure">
                    <b>{milli === null ? "—" : much(milli, d.unit)}</b>
                    {paise !== null && <small>{money(paise)}</small>}
                  </span>
                </li>
              ))}
            </ul>
            <Known
              rows={[
                [t("Rate"), d.ratePaise && money(d.ratePaise) + " / " + d.unit],
                [t("Quantity still to come"), d.forecastMilli !== null && much(d.forecastMilli, d.unit)],
                [t("Deviation limit"), d.limitBp !== null && percent(d.limitBp) + (d.usedBp > 0 ? ` · ${percent(d.usedBp)} ${t("of the limit")}` : "")],
                [t("Comes from"), d.source !== "BOQ" && t(itemSources[d.source])],
                [t("Done before the ERP"), d.earlierMilli > 0 && much(d.earlierMilli, d.unit)],
                [t("Billed before the ERP"), d.beforeErp.billed > 0 && much(d.beforeErp.billed, d.unit)],
                [t("Replaced by"), d.replacedBy],
                ["WBS", d.wbsCode],
              ]}
            />
            {d.can.part && (!d.partId || d.partSaid) && <PartPick d={d} t={t} done={() => (again((n) => n + 1), changed())} />}
            {d.statements.length > 0 && (
              <Block title={t("Deviation statement")}>
                <ul className="bookDays">
                  {d.statements.map((x) => (
                    <li key={x.id}>
                      <span>
                        <b>{x.reference}</b>
                        {x.sentOn && (
                          <small>
                            {t("Sent on")} {shortDay(x.sentOn)}
                          </small>
                        )}
                      </span>
                      <span className="siteState">{t(itemStates[x.state])}</span>
                    </li>
                  ))}
                </ul>
              </Block>
            )}
            <Block title={t("Measurement entries")} count={d.entryCount}>
              {d.entries.length ? (
                <ul className="bookDays">
                  {d.entries.map((e) => (
                    <li key={e.id} data-entry={e.reference}>
                      <span>
                        <button type="button" className="rfiOpen" onClick={() => go(measurePath, "All", e.id, d.projectId)}>
                          {e.reference}
                        </button>
                        <small>{[shortDay(e.on), e.place].filter(Boolean).join(" · ")}</small>
                      </span>
                      <span className="bookFigure">
                        <b>{much(e.quantityMilli, d.unit)}</b>
                        <small>{e.bill ?? t(entryStates[e.state])}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="siteNote">{t("No measurement in the book yet")}</p>
              )}
            </Block>
            <Block title={t("Bills and certifications")} count={d.bills.length}>
              {d.bills.length ? (
                <ul className="bookDays">
                  {d.bills.map((b, n) => (
                    <li key={b.id + n} data-in-bill={b.reference}>
                      <span>
                        <button type="button" className="rfiOpen" onClick={() => go("/bill/client-bills", "All", b.id, d.projectId)}>
                          {b.reference}
                        </button>
                        <small>{b.held ? t("Held") : t(b.state === "SUBMITTED" || b.state === "CERTIFIED" ? clientSteps[b.clientState] : billStates[b.state])}</small>
                        {b.rateRule && <small>{t(rateRules[b.rateRule])}</small>}
                        {b.certifiedMilli !== null && (
                          <small>
                            {t("Certified")} {much(b.certifiedMilli, d.unit)} · {money(b.certifiedPaise)}
                          </small>
                        )}
                      </span>
                      <span className="bookFigure">
                        <b>{much(b.quantityMilli, d.unit)}</b>
                        <small>{money(b.amountPaise)}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="siteNote">{t("In no bill yet")}</p>
              )}
            </Block>
            <Block title={t("Work of the last 31 days")}>
              {d.daily.length ? (
                <ul className="bookDays">
                  {d.daily.map((x) => (
                    <li key={x.day}>
                      <span>
                        {shortDay(x.day)}
                        {x.waiting && <small>{t("Waits for approval")}</small>}
                      </span>
                      <span className="bookFigure">
                        <b>{much(x.quantityMilli, d.unit)}</b>
                        <small>{money(x.valuePaise)}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="siteNote">{t("No work measured in these days")}</p>
              )}
            </Block>
            {d.drawings.length > 0 && (
              <Block title={t("Drawings")}>
                <DrawingRefChips refs={d.drawings} actor={actor} />
              </Block>
            )}
          </>
        )}
      </div>
    </Overlay>
  );
}
function PartPick({ d, done, t }) {
  const { busy, run, error } = useSend(t),
    [part, pick] = useState(d.partId ?? "");
  return (
    <form
      className="siteForm boqPart"
      onSubmit={(e) => {
        e.preventDefault();
        run((send) => send(`bill/boq/items/${d.id}/part`, { partId: part, version: d.version ?? undefined }, { method: "PUT" }), done);
      }}
    >
      <label>
        {t("Part of the contract")}
        <select value={part} required onChange={(e) => pick(e.target.value)}>
          <option value="">{t("Choose")}</option>
          {d.parts.map((p) => (
            <option key={p.id} value={p.id}>
              {t(p.name)}
            </option>
          ))}
        </select>
      </label>
      {error}
      {part !== (d.partId ?? "") && (
        <div className="siteButtons">
          <button className="primary" disabled={busy}>
            {t("Save")}
          </button>
        </div>
      )}
    </form>
  );
}
