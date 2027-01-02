// Money received from the client (ERP-138): what is open on each certified bill, what came
// short and why, and the receipts of the bank statement. Only Accounts enters one.
import { useState } from "react";
import { IndianRupee, Landmark, MessageSquare, Plus, ReceiptText } from "lucide-react";
import { billsPath, trackerPath } from "../../../shared/bill";
import { adviceKinds, receiptStates, shortKinds } from "../../../shared/billCert";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { RecordThread } from "../../platform/workdesk/RecordThread";
import { Overlay } from "../../platform/shell/ShellParts";
import { EntryForm, FilePick } from "../qa/testParts";
import { Facts } from "../site/deskParts";
import { money } from "./bookParts";
import { DueWord, Letter, useAskClient, Wait } from "./certParts";
import { certText } from "./certWords";
import { Tiles, uploadPaper } from "./raParts";
const paiseOf = (rupees) => Math.round(Number(rupees) * 100);
export default function Receipts({ actor, go, route, scope }) {
  const t = certText(actor.language),
    phone = usePhone(),
    project = scope && scope !== "all" ? scope : "",
    [version, bump] = useState(0),
    [page, turn] = useState(1),
    [form, open] = useState(null),
    ask = useAskClient(t),
    { data: d, error } = useServerData(true, "bill/receipts", "", { projectId: project || "all", ...(page > 1 && { page }) }, String(version), true),
    refresh = () => bump((n) => n + 1),
    done = () => (open(null), refresh()),
    entering = d?.projects.filter((p) => p.can.record && p.open.length) ?? [],
    buttons = [
      entering.length > 0 && (
        <button key="new" type="button" className="primary" onClick={() => open({ receipt: entering })}>
          <Plus size={16} aria-hidden="true" />
          {t("Enter a receipt")}
        </button>
      ),
    ].filter(Boolean);
  return (
    <div className="sitePage bookPage cbPage certPage">
      <PageHeader title={t("Money received")} parent={t("Certification and payments")} glyph={<IndianRupee />} t={t} back={() => go(trackerPath, "All", "", scope)} />
      {!d ? (
        <Wait error={error} t={t} />
      ) : (
        <div className="siteScroll siteList" data-receipts={d.total}>
          <Tiles
            list={[
              [t("Certified and not paid"), money(d.projects.reduce((n, p) => n + p.openPaise, 0))],
              [t("Short payments"), money(d.projects.reduce((n, p) => n + p.shortPaise, 0)), d.projects.some((p) => p.shortPaise) ? "bad" : undefined],
              [t("Open bills"), d.projects.reduce((n, p) => n + p.open.length, 0)],
              [t("Receipts"), d.total],
            ]}
          />
          {ask.error}
          {d.projects.map((p) => (
            <section className="siteCard" key={p.projectId} data-open-bills={p.projectId}>
              <DeskSection title={t("Open bills")} icon={ReceiptText} count={p.open.length} summary={d.projects.length > 1 ? p.projectName : undefined}>
                {!p.open.length && (
                  <p className="siteNote" role="status">
                    {t("Every certified bill is paid")}
                  </p>
                )}
                <ul className="bookDays">
                  {p.open.map((b) => (
                    <li key={b.id} data-open-bill={b.reference} data-short={b.short} data-chosen={b.id === route.id || undefined}>
                      <span>
                        <b>{b.reference}</b>
                        <small>
                          {t("Net certified")} {money(b.netPaise)} · {t("Certified on")} {fullDate(b.certifiedOn)}
                        </small>
                        {b.receivedPaise > 0 && (
                          <small>
                            {[t("Received") + " " + money(b.receivedPaise), b.advicePaise > 0 && t("Named in the advice") + " " + money(b.advicePaise)].filter(Boolean).join(" · ")}
                          </small>
                        )}
                        <small>
                          {t("Due")} {fullDate(b.dueOn)}
                        </small>
                        {b.short && (
                          <small data-tone="bad" data-reason={b.reason?.kind ?? ""}>
                            {t("Short")} {money(b.openPaise)} · {b.reason ? [t(shortKinds[b.reason.kind]), b.reason.words, fullDate(b.reason.toldOn), b.reason.documentRef].filter(Boolean).join(" · ") : t("Reason not given")}
                          </small>
                        )}
                        {(b.short || b.word === "OVERDUE") && (
                          <span className="certTools">
                            <button type="button" className="siteView" disabled={ask.busy} onClick={() => ask.ask(p.projectId, b.id)}>
                              {t("Ask the client")}
                            </button>
                            {b.short && p.can.record && (
                              <button type="button" className="siteView" onClick={() => open({ reason: b, project: p })}>
                                {t("Enter the client's reason")}
                              </button>
                            )}
                            <button type="button" className="siteView" onClick={() => open({ thread: b, project: p })}>
                              <MessageSquare size={14} aria-hidden="true" />
                              {t("Messages")}
                            </button>
                            <button type="button" className="siteView" onClick={() => go(billsPath, "All", b.id, p.projectId)}>
                              {t("Open the bill")}
                            </button>
                          </span>
                        )}
                      </span>
                      <span className="bookFigure">
                        <b data-tone={b.short ? "bad" : undefined}>{money(b.openPaise)}</b>
                        <DueWord d={b} t={t} />
                      </span>
                    </li>
                  ))}
                </ul>
              </DeskSection>
            </section>
          ))}
          <section className="siteCard">
            <DeskSection title={t("Receipts")} icon={Landmark} count={d.total}>
              {!d.rows.length && (
                <p className="siteNote" role="status">
                  {t("No money came yet")}
                </p>
              )}
              <ul className="bookDays">
                {d.rows.map((r) => (
                  <li key={r.id} data-receipt={r.bankRef} data-state={r.state} data-chosen={r.id === route.id || undefined}>
                    <span>
                      <b>{r.bankRef}</b>
                      <small>{[r.reference, fullDate(r.receivedOn), r.recordedBy].filter(Boolean).join(" · ")}</small>
                      {r.allocations.map((a) => (
                        <small key={a.billId}>{[a.bill + " " + money(a.amountPaise), a.advicePaise > 0 && t("Named in the advice") + " " + money(a.advicePaise), a.shortPaise > 0 && t("Not paid yet") + " " + money(a.shortPaise)].filter(Boolean).join(" · ")}</small>
                      ))}
                      {r.advice.map((x, i) => (
                        <small key={i}>{t(x.kind) + " " + money(x.amountPaise)}</small>
                      ))}
                      {r.note && <small>{t(r.note)}</small>}
                      {r.state === "SUBMITTED" && (
                        <button type="button" className="siteView" onClick={() => open({ flow: r })}>
                          {t("Approval")}
                        </button>
                      )}
                    </span>
                    <span className="bookFigure">
                      <b>{money(r.amountPaise)}</b>
                      <span className="siteState" data-tone={{ APPROVED: "good", SUBMITTED: "warn", RETURNED: "bad" }[r.state]}>
                        {t(receiptStates[r.state])}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              {d.total > d.size && (
                <div className="siteActs">
                  <button type="button" disabled={page === 1} onClick={() => turn(page - 1)}>
                    {t("Previous")}
                  </button>
                  <button type="button" disabled={page * d.size >= d.total} onClick={() => turn(page + 1)}>
                    {t("Next")}
                  </button>
                </div>
              )}
            </DeskSection>
          </section>
          {!phone && buttons.length > 0 && <div className="siteButtons">{buttons}</div>}
        </div>
      )}
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {form?.receipt && <ReceiptForm {...{ actor, done, t }} projects={form.receipt} today={d.today} close={() => open(null)} />}
      {form?.reason && <ReasonForm {...{ actor, done, t }} bill={form.reason} projectId={form.project.projectId} today={d.today} close={() => open(null)} />}
      {form?.flow && (
        <Overlay title={form.flow.bankRef} close={() => open(null)} t={t}>
          <Facts
            rows={[
              [t("Amount"), money(form.flow.amountPaise)],
              [t("Received on"), fullDate(form.flow.receivedOn)],
            ]}
          />
          <ApprovalProtocol docType={d.docType} docId={form.flow.id} language={actor.language} onChange={done} summary={form.flow.bankRef + " · " + money(form.flow.amountPaise)} />
        </Overlay>
      )}
      {form?.thread && (
        <Overlay title={t("Messages") + " · " + form.thread.reference} close={() => open(null)} t={t}>
          <RecordThread actor={actor} entityType="bill_bills" entityId={form.thread.id} projectId={form.project.projectId} changed={() => {}} />
        </Overlay>
      )}
      {ask.letter && <Letter {...{ actor, t }} id={ask.letter} close={ask.close} changed={refresh} />}
    </div>
  );
}
function ReceiptForm({ actor, projects, today, close, done, t }) {
  const [projectId, choose] = useState(projects[0].projectId),
    p = projects.find((x) => x.projectId === projectId),
    [files, change] = useState([]),
    [advice, name] = useState([]),
    [byBill, split] = useState(false);
  return (
    <EntryForm
      title={t("Enter a receipt")}
      press="Send for approval"
      wide
      {...{ close, done, t }}
      save={async (v, send) => {
        const allocations = byBill ? p.open.map((b) => ({ billId: b.id, amountPaise: paiseOf(v["bill:" + b.id] || 0) })).filter((a) => a.amountPaise) : undefined;
        return send("bill/receipts", {
          projectId,
          receivedOn: v.on,
          amountPaise: paiseOf(v.amount),
          bankRef: v.bankRef,
          allocations,
          adviceDeductions: advice.map((k) => ({ kind: k, amountPaise: paiseOf(v["advice:" + k] || 0), ...(k === "OTHER" && { words: v.other }) })).filter((a) => a.amountPaise),
          adviceFileId: await uploadPaper(actor, files, projectId),
          note: v.note || undefined,
        });
      }}
    >
      {projects.length > 1 && (
        <label>
          {t("Project")}
          <select value={projectId} onChange={(e) => choose(e.target.value)}>
            {projects.map((x) => (
              <option key={x.projectId} value={x.projectId}>
                {x.projectName}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="sitePair">
        <label>
          {t("Amount")} (₹)
          <input name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" max={p.openPaise / 100} required />
        </label>
        <label>
          {t("Received on")}
          <input name="on" type="date" max={today} required />
        </label>
      </div>
      <label>
        {t("Bank reference (UTR)")}
        <input name="bankRef" maxLength={60} required />
      </label>
      <label className="certCheck">
        <input type="checkbox" checked={byBill} onChange={(e) => split(e.target.checked)} />
        <span>{t("The advice names the bills")}</span>
      </label>
      {byBill ? (
        p.open.map((b) => (
          <label key={b.id}>
            {b.reference} · {t("Not paid yet")} {money(b.openPaise)}
            <input name={"bill:" + b.id} type="number" inputMode="decimal" min="0" step="0.01" max={b.openPaise / 100} />
          </label>
        ))
      ) : (
        <p className="siteNote">{t("The server gives it to the bill that was certified first.")}</p>
      )}
      <fieldset className="certPick">
        <legend>{t("Deductions that the advice names")}</legend>
        {Object.entries(adviceKinds).map(([k, label]) => (
          <label key={k}>
            <input type="checkbox" checked={advice.includes(k)} onChange={(e) => name(e.target.checked ? [...advice, k] : advice.filter((x) => x !== k))} />
            <span>{t(label)}</span>
          </label>
        ))}
      </fieldset>
      {advice.map((k) => (
        <label key={k}>
          {t(adviceKinds[k])} (₹)
          <input name={"advice:" + k} type="number" inputMode="decimal" min="0.01" step="0.01" required />
        </label>
      ))}
      {advice.includes("OTHER") && (
        <label>
          {t("What the advice names")}
          <input name="other" maxLength={60} required />
        </label>
      )}
      <FilePick {...{ actor, files, change, projectId, t }} label="Payment advice" many={false} />
      <label>
        {t("Note")}
        <input name="note" maxLength={500} />
      </label>
    </EntryForm>
  );
}
function ReasonForm({ actor, bill, projectId, today, close, done, t }) {
  const [files, change] = useState([]);
  return (
    <EntryForm
      title={t("Enter the client's reason") + " · " + bill.reference}
      {...{ close, done, t }}
      save={async (v, send) => send("bill/short-reasons", { projectId, billId: bill.id, kind: v.kind, words: v.words, on: v.on, docRef: v.docRef || undefined, fileId: await uploadPaper(actor, files, projectId) })}
    >
      <p className="siteNote">
        {t("Short")} {money(bill.openPaise)}. {t("The money stays open until it is paid.")}
      </p>
      <label>
        {t("Reason of the client")}
        <select name="kind">
          {Object.entries(shortKinds).map(([k, label]) => (
            <option key={k} value={k}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("In words, as on the paper")}
        <textarea name="words" rows={2} maxLength={500} required />
      </label>
      <div className="sitePair">
        <label>
          {t("Date")}
          <input name="on" type="date" max={today} required />
        </label>
        <label>
          {t("Number of the document")}
          <input name="docRef" maxLength={80} />
        </label>
      </div>
      <FilePick {...{ actor, files, change, projectId, t }} label="The client's document" many={false} />
    </EntryForm>
  );
}
