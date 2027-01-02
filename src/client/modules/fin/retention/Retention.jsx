// Retention and deposits (ERP-169): what our clients hold of our money, what we hold of our
// subcontractors, when each part comes back, and how much is blocked for each project. The
// figures stand in Client billing and in Subcontracts; a release starts here and goes
// through their approval. A phone reads.
import { useState } from "react";
import { CalendarClock, HandCoins, Landmark, Lock, Scale, WalletCards } from "lucide-react";
import { heldKinds, heldParts, heldTones, heldWords, retentionPath, sides } from "../../../../shared/finRetention";
import "../../../../shared/words/finRetention.js";
import { say } from "../../../../shared/words/say";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { uploadPaper } from "../../bill/raParts";
import { EntryForm, FilePick } from "../../qa/testParts";
import { Figures, Loaded, money, monthWord, percent, State } from "../centres/parts";
import { finText, fullDate } from "../words";
import "./retention.css";
const tabs = { "": sides.client, ours: sides.ours, blocked: "Blocked by project" },
  paiseOf = (rupees) => Math.round(Number(rupees) * 100);
export default function RetentionPage({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = finText(lang),
    tab = Object.hasOwn(tabs, route.q ?? "") ? (route.q ?? "") : "",
    [version, bump] = useState(0),
    [form, show] = useState(null),
    phone = usePhone(699),
    page = useServerData(true, "fin/retention", "", { projectId: scope || "all" }, "r" + version, true),
    more = { actor, lang, t, go, scope, phone, show };
  return (
    <div className="accPage centrePage heldPage">
      <PageHeader title={t("Retention and deposits")} parent={t("Accounts")} t={t} glyph={<WalletCards />} back={() => go(hasPath("/home") ? "/home" : "/", "All", "", scope)} />
      <DeskTabs label={t("Retention and deposits")}>
        {Object.entries(tabs).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={tab === k} data-tab={k || "client"} onClick={() => go(retentionPath, "All", "", scope, k ? { q: k } : {})}>
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      <Loaded of={page} t={t}>
        {(d) => (
          <>
            <Figures
              rows={[
                [sides.client, money(d.client.balancePaise)],
                ["Of this withheld", money(d.client.withheldPaise)],
                [sides.ours, money(d.ours.balancePaise)],
              ]}
              t={t}
            />
            {tab === "blocked" ? <Blocked {...{ d, lang, t }} /> : <Side side={tab === "ours" ? "ours" : "client"} {...{ d, ...more }} />}
          </>
        )}
      </Loaded>
      {form && <ReleaseForm {...{ actor, lang, t }} r={form} close={() => show(null)} done={() => (show(null), bump((n) => n + 1))} />}
    </div>
  );
}
// ---------- one side ----------
const Word = ({ r, lang }) => <State tone={heldTones[r.word]}>{say(lang, heldWords[r.word], { n: r.days })}</State>;
// When the parts come back, in the words of the rule.
const partWords = (r, p, lang, t) => [p.bp && r.parts.length > 1 && percentWord(p.bp), t(p.part ? heldParts[p.part] : "when the client agrees"), p.on && fullDate(p.on)].filter(Boolean).join(" · ");
const percentWord = (bp) => (bp / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 }) + " %";
function Side({ side, d, actor, lang, t, go, phone, show }) {
  const s = d[side],
    ours = side === "ours",
    discount = d.discount.on && s.presentPaise !== null,
    // The paper of a release, in the module that keeps it.
    open = (r) => go(ours ? "/ctr/retention" : "/bill/guarantees", "All", "", r.projectId, ours ? { id: r.request?.id ?? "" } : { q: "requests", id: r.request?.id ?? "" });
  return (
    <>
      <section className="accCard" data-side={side} data-sum={s.balancePaise}>
        <DeskSection title={t(sides[side])} icon={ours ? HandCoins : Landmark} count={s.rows.length}>
          {!s.rows.length && (
            <p className="accNote" role="status">
              {t(ours ? "We hold no money of a subcontractor" : "No client holds our money")}
            </p>
          )}
          {s.rows.length > 0 && (
            <div className="accTable heldTable">
              <table>
                <thead>
                  <tr>
                    <th>{t(ours ? "Party" : "Contract")}</th>
                    <th>{t("Kind")}</th>
                    <th className="num">{t("Held money")}</th>
                    <th className="num">{t("Released")}</th>
                    <th className="num">{t("Left to release")}</th>
                    {discount && <th className="num">{t("At present value")}</th>}
                    <th>{t("When it comes back")}</th>
                    <th>{t("Status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {s.rows.map((r) => (
                    <tr key={r.id} data-row={r.id} data-word={r.word}>
                      <th scope="row">
                        {ours ? r.party.name : r.projectName}
                        <small>{ours ? r.projectName + " · " + r.contractNo : r.party.name + " · " + r.contractNo}</small>
                      </th>
                      <td data-name={t("Kind")}>
                        <span>
                          {t(heldKinds[r.kind])}
                          {r.no && <small>{r.no}</small>}
                        </span>
                      </td>
                      <td className="num" data-name={t("Held money")}>
                        {money(r.heldPaise)}
                      </td>
                      <td className="num" data-name={t("Released")}>
                        {money(r.releasedPaise)}
                      </td>
                      <td className="num" data-name={t("Left to release")}>
                        <b>{money(r.balancePaise)}</b>
                      </td>
                      {discount && (
                        <td className="num" data-name={t("At present value")}>
                          {money(r.presentPaise)}
                        </td>
                      )}
                      <td data-name={t("When it comes back")}>
                        <span className="heldWhen">
                          {r.parts.map((p, i) => (
                            <span key={i}>{partWords(r, p, lang, t)}</span>
                          ))}
                          {r.planned && r.parts.some((p) => p.on) && <small>{t("planned, by the completion date")}</small>}
                          {r.inExchange && <small>{t("against a bank guarantee")}</small>}
                        </span>
                      </td>
                      <td data-name={t("Status")}>
                        <span className="heldWord">
                          <Word r={r} lang={lang} />
                          {r.request && (
                            <button type="button" className="accLink" onClick={() => open(r)}>
                              {r.request.reference}
                            </button>
                          )}
                          {!phone && r.canRelease && (
                            <button type="button" className="heldAsk" onClick={() => show(r)}>
                              {t(ours ? "Release the money" : "Ask for the release")}
                            </button>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {d.discount.on && !d.discount.bp && <p className="accNote">{t("Enter the discount rate in Accounts settings. Confirm it with the statutory auditor.")}</p>}
          {discount && (
            <p className="accNote">
              {say(lang, "Present value at {rate} a year. The books keep the face value. Confirm with the statutory auditor.", { rate: percent(d.discount.bp) })}
            </p>
          )}
        </DeskSection>
      </section>
      {s.match && <Match rows={s.match} {...{ lang, t, actor }} />}
    </>
  );
}
// Each balance beside its ledger account.
function Match({ rows, t }) {
  const wrong = rows.filter((m) => m.word !== "EQUAL").length;
  return (
    <section className="accCard" data-match={wrong}>
      <DeskSection title={t("Compared with the books")} icon={Scale} count={rows.length}>
        {!rows.length && (
          <p className="accNote" role="status">
            {t("Nothing to compare")}
          </p>
        )}
        {rows.length > 0 && (
          <div className="accTable heldTable">
            <table>
              <thead>
                <tr>
                  <th>{t("Party")}</th>
                  <th>{t("Kind")}</th>
                  <th className="num">{t("By the papers")}</th>
                  <th className="num">{t("In the books")}</th>
                  <th className="num">{t("Difference")}</th>
                  <th>{t("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.projectId + m.party.code + m.kind} data-account={m.account} data-state={m.word}>
                    <th scope="row">
                      {m.party.name ?? t("No party")}
                      <small>{m.projectName}</small>
                    </th>
                    <td data-name={t("Kind")}>
                      <span>
                        {t(heldKinds[m.kind])}
                        <small>{m.account}</small>
                      </span>
                    </td>
                    <td className="num" data-name={t("By the papers")}>
                      {money(m.papersPaise)}
                    </td>
                    <td className="num" data-name={t("In the books")}>
                      {money(m.booksPaise)}
                    </td>
                    <td className="num" data-name={t("Difference")}>
                      {money(m.differencePaise)}
                    </td>
                    <td data-name={t("Status")}>
                      <State tone={m.word === "EQUAL" ? "good" : "bad"}>{t(m.word === "EQUAL" ? "Equal" : "Difference")}</State>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {wrong > 0 && <p className="accNote">{t("Bills of before the ERP are not in the books. Their retention and deposit need an opening entry.")}</p>}
      </DeskSection>
    </section>
  );
}
// ---------- blocked money ----------
function Blocked({ d, lang, t }) {
  const b = d.blocked,
    name = (r) => r.name ?? t("Tenders"),
    some = (n) => (n ? money(n) : "—");
  return (
    <>
      <section className="accCard" data-blocked={b.rows.length}>
        <DeskSection title={t("Blocked by project")} icon={Lock} count={b.rows.length}>
          <div className="accTable heldTable">
            <table>
              <thead>
                <tr>
                  <th>{t("Project")}</th>
                  <th className="num">{t("With the client")}</th>
                  <th className="num">{t("Earnest money")}</th>
                  <th className="num">{t("Blocked in all")}</th>
                  <th className="num">{t("We hold of others")}</th>
                  <th className="num">{t("Net blocked")}</th>
                  <th>{t("When it comes back")}</th>
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r) => (
                  <tr key={r.id} data-project={r.id}>
                    <th scope="row">{name(r)}</th>
                    <td className="num" data-name={t("With the client")}>
                      {some(r.blockedPaise - r.emdPaise)}
                    </td>
                    <td className="num" data-name={t("Earnest money")}>
                      {some(r.emdPaise)}
                    </td>
                    <td className="num" data-name={t("Blocked in all")}>
                      <b>{money(r.blockedPaise)}</b>
                    </td>
                    <td className="num" data-name={t("We hold of others")}>
                      {some(r.heldByUsPaise)}
                    </td>
                    <td className="num" data-name={t("Net blocked")}>
                      {money(r.netPaise)}
                    </td>
                    <td data-name={t("When it comes back")}>
                      <span className="heldWhen">
                        {r.months.length
                          ? r.months.map((m) => (
                              <span key={m.month ?? "none"}>
                                {m.month ? monthWord(m.month, lang) : t("No day yet")} · {money(m.amountPaise)}
                              </span>
                            ))
                          : "—"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {b.guarantees > 0 && (
            <p className="accNote" data-by-guarantee={b.byGuaranteePaise}>
              {say(lang, "Earnest money given as a bank guarantee: {amount}. It blocks no money but its margin.", { amount: money(b.byGuaranteePaise) })}
            </p>
          )}
          <p className="accNote">{t("The margin money of bank guarantees is added when Accounts has the register of bank guarantees.")}</p>
        </DeskSection>
      </section>
      <section className="accCard" data-flow={d.flow.length}>
        <DeskSection title={t("Expected by month")} icon={CalendarClock} count={d.flow.length}>
          <div className="accTable heldTable">
            <table>
              <thead>
                <tr>
                  <th>{t("Month")}</th>
                  <th className="num">{t("In from clients")}</th>
                  <th className="num">{t("Out to subcontractors")}</th>
                </tr>
              </thead>
              <tbody>
                {d.flow.map((m) => (
                  <tr key={m.month ?? "none"} data-month={m.month ?? "none"}>
                    <th scope="row">{m.month ? monthWord(m.month, lang) : t("No day yet")}</th>
                    <td className="num" data-name={t("In from clients")}>
                      {some(m.inPaise)}
                    </td>
                    <td className="num" data-name={t("Out to subcontractors")}>
                      {some(m.outPaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DeskSection>
      </section>
    </>
  );
}
// ---------- a release ----------
function ReleaseForm({ actor, r, lang, close, done, t }) {
  const ours = r.side === "ours",
    exchange = !ours && r.inExchange,
    [files, change] = useState([]),
    [bank, pick] = useState([]);
  return (
    <EntryForm
      title={t(ours ? "Release the money" : "Ask for the release") + " · " + r.projectName}
      press="Send for approval"
      wide={exchange}
      {...{ close, done, t }}
      save={async (v, send) =>
        send(
          `fin/retention/${encodeURIComponent(r.id)}/release`,
          ours
            ? { amountPaise: paiseOf(v.amount), reason: v.reason }
            : {
                note: v.note,
                certificateFileId: await uploadPaper(actor, files, r.projectId),
                ...(exchange && {
                  guarantee: {
                    number: v.number,
                    bank: v.bank,
                    amountPaise: paiseOf(v.guaranteeAmount),
                    issuedOn: v.issuedOn || undefined,
                    validTo: v.validTo,
                    fileId: await uploadPaper(actor, bank, r.projectId),
                  },
                }),
              },
        )
      }
    >
      <p className="siteNote">
        {ours ? r.party.name + " · " + r.contractNo : r.rule} · {money(r.duePaise)}
      </p>
      {ours ? (
        <>
          <label>
            {t("Amount")} (₹)
            <input name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" max={r.duePaise / 100} defaultValue={r.duePaise / 100} required />
          </label>
          <label>
            {t("Reason")}
            <textarea name="reason" rows={2} maxLength={500} required />
          </label>
        </>
      ) : (
        <>
          <FilePick {...{ actor, files, change, t }} projectId={r.projectId} label="Completion certificate" many={false} />
          {exchange && (
            <>
              <p className="siteNote">{t("The contract gives the money back against a bank guarantee. It comes into the register with this request.")}</p>
              <div className="sitePair">
                <label>
                  {t("Number of the guarantee")}
                  <input name="number" maxLength={80} required />
                </label>
                <label>
                  {t("Bank")}
                  <input name="bank" maxLength={120} required />
                </label>
              </div>
              <div className="sitePair">
                <label>
                  {t("Amount of the guarantee")} (₹)
                  <input name="guaranteeAmount" type="number" inputMode="decimal" min={r.duePaise / 100} step="0.01" defaultValue={r.duePaise / 100} required />
                </label>
                <label>
                  {t("Valid to")}
                  <input name="validTo" type="date" required />
                </label>
              </div>
              <FilePick {...{ actor, t }} files={bank} change={pick} projectId={r.projectId} label="Paper of the bank" many={false} />
            </>
          )}
          <label>
            {t("A sentence of your own for the letter")}
            <textarea name="note" rows={2} maxLength={500} />
          </label>
        </>
      )}
    </EntryForm>
  );
}
