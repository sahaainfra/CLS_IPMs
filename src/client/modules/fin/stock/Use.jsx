import { ClipboardCheck, HandCoins, Scale } from "lucide-react";
import { useState } from "react";
import { noTheory, useWords } from "../../../../shared/finStock";
import { Overlay } from "../../../platform/shell/ShellParts";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { money, percent, State } from "../centres/parts";
import { fullDate } from "../words";
import { figure, Name, Open, signedPercent, Table } from "./parts";
// What was used against what should have been used: by the limits of the client's contract,
// by the norms of Stores, and the free material of the subcontractors.
const tones = { WITHIN: "good", BEYOND: "bad", NOT_KNOWN: "wait" },
  limit = (r) => (r.minusBp == null ? "+" + percent(r.plusBp) : r.plusBp === r.minusBp ? "±" + percent(r.plusBp) : "+" + percent(r.plusBp) + (r.minusBp ? " / −" + percent(r.minusBp) : ""));
const Word = ({ r, t }) => (
  <span className="stockWords">
    <State tone={tones[r.word]}>{t(r.under ? "Below the limit" : useWords[r.word])}</State>
    {r.beyondMilli > 0 && <b>{figure(r.beyondMilli, r.unit)}</b>}
    {r.why && <small>{t(noTheory[r.why] ?? noTheory.NONE)}</small>}
  </span>
);
const columns = (first) => [
  ["Material", first],
  ["Theory", (r) => figure(r.shouldMilli, r.unit), true],
  ["Used", (r) => figure(r.usedMilli, r.unit), true],
  ["Difference", (r) => (r.differenceMilli == null ? "—" : <Name name={figure(r.differenceMilli, r.unit)} small={signedPercent(r.bp)} />), true, (r) => r.differenceMilli == null],
  ["Limit", limit, true],
];
const beyond = ["Value beyond the limit", (r) => (r.beyondPaise == null ? "—" : <Name name={money(r.beyondPaise)} small={money(r.ratePaise) + " / " + r.unit} />), true, (r) => r.beyondPaise == null];
const states = { DRAFT: "Draft", SUBMITTED: "Waiting for approval", RETURNED: "Sent back", APPROVED: "Approved", REJECTED: "Rejected" };
export function Use({ d, t }) {
  const [works, open] = useState(null);
  return (
    <>
      {d.projects.map((p) => (
        <section className="accCard" key={p.id} data-project={p.id}>
          <p className="stockProject">{p.name}</p>
          {p.client.rows.length > 0 && (
            <div data-client={p.client.reference}>
              <DeskSection title={[p.client.reference, p.client.bill?.split("/").at(-1)].filter(Boolean).join(" · ")} icon={ClipboardCheck} count={p.client.rows.length}>
                <p className="accNote">{fullDate(p.client.on) + " · " + t("The check for the client: certified quantities and the limits of the contract, from the start of the work.")}</p>
                <Table name="client" rows={p.client.rows} keyOf={(r) => r.material} columns={[...columns((r) => t(r.material)), ["State", (r) => <Word {...{ r, t }} />], beyond]} t={t} />
              </DeskSection>
            </div>
          )}
          <div data-stores={p.stores.length}>
            <DeskSection title={t("By the records of Stores")} icon={Scale} count={p.stores.length}>
              <p className="accNote">{t("Issued less returned in these days, against the work done, the mix designs and the allowed wastage.")}</p>
              {p.stores.length ? (
                <Table
                  name="stores"
                  rows={p.stores}
                  keyOf={(r) => r.code}
                  columns={[
                    ...columns((r) => (
                      <>
                        <Open onClick={() => open(r)}>{r.item}</Open>
                        <small>{r.code}</small>
                      </>
                    )),
                    ["State", (r) => <Word {...{ r, t }} />],
                    beyond,
                  ]}
                  t={t}
                />
              ) : (
                <p className="accNote">{t("No cement, steel or aggregate was used in these days")}</p>
              )}
            </DeskSection>
          </div>
          {p.free.length > 0 && (
            <div data-free={p.free.length}>
              <DeskSection title={t("Free material")} icon={HandCoins} count={p.free.length}>
                <Table
                  name="free"
                  rows={p.free}
                  keyOf={(r) => r.id}
                  columns={[
                    ["Subcontractor", (r) => <Name name={r.firm} small={r.reference + " · " + r.workOrder} />],
                    ["Material", (r) => r.item],
                    ["Theory", (r) => figure(r.dueMilli, r.unit), true],
                    ["Too much", (r) => figure(r.excessMilli, r.unit), true],
                    ["To recover", (r) => money(r.recoveryPaise), true],
                    ["State", (r) => <State tone={r.state === "APPROVED" ? "good" : undefined}>{t(states[r.state] ?? r.state)}</State>],
                  ]}
                  t={t}
                />
              </DeskSection>
            </div>
          )}
        </section>
      ))}
      <p className="accNote">{t("Concrete is compared through its cement, sand and aggregate.")}</p>
      {works && (
        <Overlay title={works.item} close={() => open(null)} t={t}>
          <div className="accAbout">
            <ul className="accLevels">
              {works.works.map((w) => (
                <li key={w.kind + w.name} data-work={w.name}>
                  <span>
                    <b>{w.name}</b>
                    <small>
                      {t("Theory")} {figure(w.shouldMilli, works.unit)}
                    </small>
                    {w.why && <small>{t(noTheory[w.why] ?? noTheory.NONE)}</small>}
                  </span>
                  <span className="postMoney">{figure(w.usedMilli, works.unit)}</span>
                </li>
              ))}
            </ul>
          </div>
        </Overlay>
      )}
    </>
  );
}
