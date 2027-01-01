// Deductions and advances (ERP-135): the working of a bill, what the client has received
// back of the advance and when it will be cleared, retention and security deposit up to
// their limits, milestone money withheld, and what the client deducts besides.
import { useState } from "react";
import { Banknote, CalendarClock, HandCoins, Landmark, Milestone, Percent, Plus, ShieldAlert } from "lucide-react";
import { clientDeductionKinds, deductionsPath } from "../../../shared/bill";
import { advanceStates, decisions, deductionTabs, withheldStates } from "../../../shared/billDeductions";
import { fullDate } from "../../../shared/longDate";
import { hindranceCauses } from "../../../shared/site";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm, FilePick } from "../qa/testParts";
import { Facts } from "../site/deskParts";
import { money, monthName } from "./bookParts";
import { Deductions, DeductionState, Expected, percent, PhoneLine, Register } from "./deductionParts";
import { Tiles, uploadPaper } from "./raParts";
import { raText } from "./raWords";
const sources = { "": "advances-summary", retention: "advances-summary", withheld: "withheld", client: "client-deductions" },
  open = ["EXPECTED", "DISPUTED"],
  days = (milli) => (milli / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 }),
  paiseOf = (rupees) => Math.round(Number(rupees) * 100),
  Wait = ({ error, t }) => (error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>);
export default function DeductionsPage({ actor, go, route, scope }) {
  const t = raText(actor.language),
    project = scope && scope !== "all" ? scope : "",
    // The tab, and under all projects the project that is looked at: withheld.NH44-B
    [named, picked = ""] = (route.q ?? "").split("."),
    tab = Object.hasOwn(deductionTabs, named) ? named : "",
    [version, bump] = useState(0),
    { data, error } = useServerData(true, "bill/" + sources[tab], "", { projectId: project || "all" }, tab + version, true),
    p = data?.projects.find((x) => x.projectId === picked) ?? data?.projects[0],
    View = { "": Advances, retention: Retention, withheld: Withheld, client: ClientDeductions }[tab],
    look = (next, of = picked) => {
      const q = next + (of ? "." + of : "");
      go(deductionsPath, "All", "", scope, q ? { q } : {});
    };
  return (
    <div className="sitePage bookPage cbPage">
      <PageHeader
        title={t("Deductions and advances")}
        parent={t("Client billing")}
        glyph={<Percent />}
        t={t}
        back={() => go("/home", "All", "", scope)}
        project={
          !project && data?.projects.length > 1 ? (
            <select aria-label={t("Project")} value={p?.projectId} onChange={(e) => look(tab, e.target.value)}>
              {data.projects.map((x) => (
                <option key={x.projectId} value={x.projectId}>
                  {x.projectName}
                </option>
              ))}
            </select>
          ) : null
        }
      />
      <DeskTabs label={t("Deductions and advances")}>
        {Object.entries(deductionTabs).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={tab === k} data-tab={k || "advances"} onClick={() => look(k)}>
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      {/* The answer of the tab before is not the one of this tab. */}
      {!p || !View.has(p) ? (
        <Wait error={error} t={t} />
      ) : (
        <View key={p.projectId} {...{ actor, d: p, today: data.today, docType: data.docType, t, go }} id={route.id} refresh={() => bump((n) => n + 1)} />
      )}
    </div>
  );
}
// The list with its buttons: below it on a desk, in the bar of the thumb on a phone.
function Shell({ buttons, children, t, ...more }) {
  const phone = usePhone(),
    list = buttons.filter(Boolean);
  return (
    <>
      <div className="siteScroll siteList" {...more}>
        {children}
        {!phone && list.length > 0 && <div className="siteButtons">{list}</div>}
      </div>
      {phone && list.length > 0 && <PhoneActionBar t={t}>{list}</PhoneActionBar>}
    </>
  );
}
// ---------- advances ----------
const billName = (r, t) => r.bill ?? t("Before these bills");
// What each bill took, with what was before, up to the total of the ledger.
function ByBill({ name, rows, totalPaise, t }) {
  return (
    <>
      <Register
        name={name}
        empty="No bill took anything yet"
        rows={rows}
        keyOf={(r) => r.bill ?? "before"}
        columns={[
          ["Bill", (r) => billName(r, t)],
          ["Up to", (r) => (r.periodTo ? fullDate(r.periodTo) : "")],
          ["Gross", (r) => (r.grossPaise ? money(r.grossPaise) : ""), true],
          ["Amount", (r) => money(r.amountPaise), true],
        ]}
        phoneRow={(r) => (
          <PhoneLine
            title={billName(r, t)}
            small={[r.periodTo && fullDate(r.periodTo) + " · " + t("Gross") + " " + money(r.grossPaise)]}
            amount={money(r.amountPaise)}
          />
        )}
        t={t}
      />
      {rows.length > 0 && (
        <p className="bookSum" data-total={name}>
          <span>{t("Total")}</span>
          <span>{money(totalPaise)}</span>
        </p>
      )}
    </>
  );
}
function Advances({ actor, d, today, docType, id, refresh, t }) {
  const a = d.advance,
    plan = a.schedule,
    [form, show] = useState(false),
    enter = d.can.advance && a.roomPaise > 0,
    month = (m) => monthName(m, actor.language);
  return (
    <Shell
      t={t}
      data-advances={a.outstandingPaise}
      buttons={[
        enter && (
          <button key="enter" type="button" className="primary" onClick={() => show(true)}>
            <Plus size={16} aria-hidden="true" />
            {t("Enter an advance")}
          </button>
        ),
      ]}
    >
      <BillWorking {...{ actor, t }} bills={d.bills} first={id} />
      <section className="siteCard" data-advance-card={d.projectId}>
        <DeskSection title={t("Mobilisation advance")} icon={Banknote}>
          {a.receivedPaise || a.bp ? (
            <>
              <Tiles
                list={[
                  [t("Received"), money(a.receivedPaise)],
                  [t("Recovered"), money(a.recoveredPaise)],
                  [t("Outstanding"), money(a.outstandingPaise)],
                  [t("Cleared in"), plan.clearedIn ? month(plan.clearedIn) : a.outstandingPaise ? t("Not within the plan") : "—"],
                ]}
              />
              <Facts
                rows={[
                  [t("Contract"), d.contractNo],
                  [t("Recovery"), a.recoveryRule],
                  [t("Interest"), a.interest ? a.interest + (a.interestBp ? " · " + percent(a.interestBp) : " · " + t("the rate is not entered")) : t("Interest free")],
                  ...a.received.map((r) => [t("Instalment") + " " + r.no, money(r.amountPaise) + " · " + fullDate(r.receivedOn)]),
                  ...a.guarantees.map((g) => [
                    g.number,
                    [money(g.amountPaise), g.validTo && t(g.ended ? "ended on" : "in force until") + " " + fullDate(g.validTo)].filter(Boolean).join(" · "),
                  ]),
                ]}
              />
            </>
          ) : (
            <p className="siteNote" role="status">
              {t("The contract has no mobilisation advance")}
            </p>
          )}
        </DeskSection>
      </section>
      {a.waiting.map((r) => (
        <section className="siteCard" key={r.id} data-waiting-advance={r.reference}>
          <DeskSection title={r.reference} icon={Banknote} summary={t(advanceStates[r.state])}>
            <Facts
              rows={[
                [t("Amount"), money(r.amountPaise)],
                [t("Received on"), fullDate(r.receivedOn)],
                [t("Bank reference (UTR)"), r.bankRef],
                [t("Guarantee"), r.guarantee],
                [t("Sent back"), r.sentBack],
              ]}
            />
            {r.state === "SUBMITTED" && (
              <ApprovalProtocol docType={docType} docId={r.id} language={actor.language} onChange={refresh} summary={r.reference + " · " + money(r.amountPaise)} />
            )}
          </DeskSection>
        </section>
      ))}
      {a.rows.length > 0 && (
        <section className="siteCard">
          <DeskSection title={t("Recovered, by bill")} icon={HandCoins} count={a.rows.length}>
            <ByBill name="recovered" rows={a.rows} totalPaise={a.recoveredPaise} t={t} />
          </DeskSection>
        </section>
      )}
      {a.outstandingPaise > 0 && (
        <section className="siteCard" data-schedule={plan.clearedIn ?? ""}>
          <DeskSection title={t("Recovery by the billing plan")} icon={CalendarClock} count={plan.months.length}>
            <Register
              name="schedule"
              empty="The budget has no billing plan after the last bill"
              rows={plan.months}
              keyOf={(m) => m.month}
              columns={[
                ["Month", (m) => month(m.month)],
                ["Planned billing", (m) => money(m.plannedPaise), true],
                ["Recovery", (m) => money(m.amountPaise), true],
                ["Outstanding", (m) => money(m.outstandingPaise), true],
              ]}
              phoneRow={(m) => (
                <PhoneLine
                  title={month(m.month)}
                  small={[t("Planned billing") + " " + money(m.plannedPaise), t("Outstanding") + " " + money(m.outstandingPaise)]}
                  amount={money(m.amountPaise)}
                />
              )}
              t={t}
            />
            {plan.leftPaise > 0 && plan.months.length > 0 && (
              <p className="siteWarn" role="note">
                {t("Outstanding at the end of the plan")} {money(plan.leftPaise)}
              </p>
            )}
          </DeskSection>
        </section>
      )}
      {form && <AdvanceForm {...{ actor, d, today, t }} close={() => show(false)} done={() => (show(false), refresh())} />}
    </Shell>
  );
}
Advances.has = (d) => !!d.advance;
// One bill with every line of its deductions, as the picture of the page has it.
function BillWorking({ bills, first, t }) {
  const [picked, pick] = useState(""),
    id = picked || (bills.some((b) => b.id === first) ? first : bills[0]?.id),
    { data: d, error } = useServerData(!!id, "bill/deductions", "", { billId: id }, id, true),
    bill = bills.find((b) => b.id === id),
    name = (b) => b.reference.split("/").at(-1) + (b.revision ? " Rev " + b.revision : "");
  if (!bill) return null;
  if (!d || d.billId !== id) return <Wait error={error} t={t} />;
  return (
    <>
      <Deductions
        t={t}
        title={t("Deductions on {bill}").replace("{bill}", name(bill))}
        view={{ ...d, deductions: d.lines }}
        before={
          bills.length > 1 && (
            <label className="cbPick">
              {t("Bill")}
              <select value={id} onChange={(e) => pick(e.target.value)}>
                {bills.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.reference + (b.revision ? " Rev " + b.revision : "")}
                  </option>
                ))}
              </select>
            </label>
          )
        }
      />
      <Expected rows={d.expected} t={t} />
    </>
  );
}
function AdvanceForm({ actor, d, today, close, done, t }) {
  const [files, change] = useState([]),
    guarantees = d.advance.guarantees.filter((g) => !g.ended);
  return (
    <EntryForm
      title={t("Enter an advance") + " · " + d.projectName}
      press="Send for approval"
      {...{ close, done, t }}
      save={async (v, send) =>
        send("bill/advance-receipts", {
          projectId: d.projectId,
          receivedOn: v.on,
          amountPaise: paiseOf(v.amount),
          bankRef: v.bankRef,
          guaranteeId: v.guarantee || undefined,
          adviceFileId: await uploadPaper(actor, files, d.projectId),
        })
      }
    >
      <p className="siteNote">
        {t("The contract still gives")} {money(d.advance.roomPaise)}
      </p>
      <div className="sitePair">
        <label>
          {t("Amount")} (₹)
          <input name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" max={d.advance.roomPaise / 100} required />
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
      <label>
        {t("Bank guarantee of this advance")}
        <select name="guarantee">
          <option value="">{t("Choose")}</option>
          {guarantees.map((g) => (
            <option key={g.id} value={g.id}>
              {g.number}
            </option>
          ))}
        </select>
      </label>
      <FilePick {...{ actor, files, change, t }} projectId={d.projectId} label="Payment advice" many={false} />
    </EntryForm>
  );
}
// ---------- retention and security deposit ----------
function Retention({ d, t }) {
  return (
    <Shell t={t} buttons={[]} data-retention={d.retention.heldPaise}>
      {[
        ["retention", "Retention", d.retention],
        ["security", "Security deposit", d.security],
      ].map(([key, title, x]) => (
        <section className="siteCard" key={key} data-kept={key}>
          <DeskSection title={t(title)} icon={Landmark} count={x.rows.length}>
            {!x.bp && !x.heldPaise ? (
              <p className="siteNote" role="status">
                {t("Not in contract")}
              </p>
            ) : (
              <>
                <Tiles
                  list={[
                    [t("Held by the client"), money(x.heldPaise)],
                    [t("From each bill"), x.bp ? percent(x.bp) : "—"],
                    [t("Limit"), x.limitPaise == null ? t("No limit in the contract") : money(x.limitPaise)],
                    [t("Left to the limit"), x.leftPaise == null ? "—" : money(x.leftPaise)],
                  ]}
                />
                <ByBill name={key} rows={x.rows} totalPaise={x.heldPaise} t={t} />
              </>
            )}
          </DeskSection>
        </section>
      ))}
    </Shell>
  );
}
Retention.has = (d) => !!d.retention;
// ---------- withheld ----------
const late = (r, t) => (r.daysLate ? r.daysLate + " " + t("days late") : null),
  held = (r) => r.milestone + " · " + r.name;
function Withheld({ d, refresh, t }) {
  const [asked, ask] = useState(null),
    [entry, enter] = useState(false),
    c = d.completion,
    canEnter = d.can.record && d.bills.length > 0 && d.late.length > 0,
    done = () => (ask(null), enter(false), refresh());
  return (
    <Shell
      t={t}
      data-withheld={d.heldPaise}
      buttons={[
        canEnter && (
          <button key="enter" type="button" onClick={() => enter(true)}>
            <Plus size={16} aria-hidden="true" />
            {t("Enter withheld money")}
          </button>
        ),
      ]}
    >
      <Tiles
        list={[
          [t("Withheld"), money(d.heldPaise)],
          [t("Refunded"), money(d.refundedPaise)],
          [t("Completion due"), c ? fullDate(c.dueOn) : "—"],
          [t("Work completed"), c?.achievedOn ? fullDate(c.achievedOn) : t("Not yet")],
        ]}
      />
      {d.late.length > 0 && (
        <section className="siteCard" data-late={d.late.length}>
          <DeskSection title={t("Withheld with the next bill")} icon={Milestone} count={d.late.length}>
            <ul className="bookDays">
              {d.late.map((m) => (
                <li key={m.id} data-row={m.code}>
                  <PhoneLine title={m.code + " · " + m.name} small={[t("Due") + " " + fullDate(m.dueOn), m.bp && percent(m.bp)]} amount={money(m.amountPaise)} />
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      )}
      {!d.rows.length && (
        <p className="siteCard siteNote" role="status">
          {t("The client has withheld no milestone money")}
        </p>
      )}
      {d.rows.map((r) => (
        <section className="siteCard" key={r.id} data-withheld-row={r.reference} data-state={r.state}>
          <DeskSection title={r.reference + " · " + r.milestone} icon={Milestone}>
            <div className="siteHead">
              <h3>
                {money(r.amountPaise)}
                <small>{held(r)}</small>
              </h3>
              <span className="siteState" data-state={r.state} data-tone={r.state === "REFUNDED" ? "good" : undefined}>
                {t(withheldStates[r.state])}
              </span>
            </div>
            <Tiles
              list={[
                [t("Withheld"), money(r.amountPaise)],
                [t("Of the contract value"), r.bp ? percent(r.bp) : "—"],
                [t("Due"), fullDate(r.dueOn)],
                [t("Achieved"), r.achievedOn ? fullDate(r.achievedOn) : t("Not yet")],
              ]}
            />
            <Facts
              rows={[
                [t("Delay"), late(r, t)],
                [t("Withheld in"), r.bill],
                [t("Refund rule"), r.rule ? t(r.rule) : t("Not in contract")],
                [
                  t("What happens next"),
                  r.state === "REFUNDED"
                    ? null
                    : r.state === "REFUND_ASKED" || (r.byCompletion && c?.inTime)
                      ? t("The next bill claims it")
                      : r.byCompletion
                        ? c?.achievedOn
                          ? t("The work was completed late, so the contract does not give it back")
                          : t("Refundable when the work is completed in time")
                        : t("The Project Manager asks the client for it"),
                ],
                [t("Asked on"), r.askedOn && fullDate(r.askedOn) + " · " + r.askedRef],
                [t("Refunded in"), r.refundBill && r.refundBill + " · " + fullDate(r.refundedOn)],
              ]}
            />
            {d.can.ask && r.state === "WITHHELD" && !r.byCompletion && (
              <div className="siteButtons">
                <button type="button" onClick={() => ask(r)}>
                  {t("Ask for the refund")}
                </button>
              </div>
            )}
          </DeskSection>
        </section>
      ))}
      {asked && (
        <EntryForm
          title={t("Ask for the refund") + " · " + asked.reference}
          close={() => ask(null)}
          {...{ done, t }}
          save={(v, send) => send(`bill/withheld/${asked.id}/ask-refund`, v)}
        >
          <p className="siteNote">{t("The next bill claims the money from now on.")}</p>
          <div className="sitePair">
            <label>
              {t("Date of our letter")}
              <input name="on" type="date" required />
            </label>
            <label>
              {t("Number of our letter")}
              <input name="letterNo" maxLength={80} required />
            </label>
          </div>
        </EntryForm>
      )}
      {entry && (
        <EntryForm
          title={t("Enter withheld money")}
          close={() => enter(false)}
          {...{ done, t }}
          save={(v, send) => send("bill/withheld", { projectId: d.projectId, ...v })}
        >
          <p className="siteNote">{t("Only for a bill of before the ERP. The amount comes from the contract.")}</p>
          <label>
            {t("Milestone")}
            <select name="milestoneId" required>
              {d.late.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code + " · " + m.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Bill")}
            <select name="billId" required>
              {d.bills.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.reference}
                </option>
              ))}
            </select>
          </label>
        </EntryForm>
      )}
    </Shell>
  );
}
Withheld.has = (d) => "completion" in d;
// ---------- what the client deducts ----------
const Days = ({ h, t }) => (
  <ul className="cbDelay">
    {h.causes.length ? (
      h.causes.map((c) => (
        <li key={c.cause}>
          {t(hindranceCauses[c.cause])}: {days(c.daysMilli)} {t("days")} ({c.nos.join(", ")})
        </li>
      ))
    ) : (
      <li>{t("No hindrance that gives more time")}</li>
    )}
  </ul>
);
function ClientDeductions({ actor, d, today, docType, id, go, refresh, t }) {
  const [form, show] = useState(null),
    done = () => (show(null), refresh()),
    left = (r) => open.includes(r.state);
  return (
    <Shell
      t={t}
      data-client-deductions={d.rows.length}
      buttons={[
        d.can.record && (
          <button key="record" type="button" className="primary" onClick={() => show("record")}>
            <Plus size={16} aria-hidden="true" />
            {t("Enter a client deduction")}
          </button>
        ),
      ]}
    >
      <p className="siteNote">{t("The client names these on paper. The ERP never works one out by itself.")}</p>
      {!d.rows.length && (
        <p className="siteCard siteNote" role="status">
          {t("The client has named no deduction")}
        </p>
      )}
      {d.rows.map((r) => (
        <section className="siteCard" key={r.id} data-client-deduction={r.reference} data-state={r.state} data-decision={r.decision ?? ""}>
          <DeskSection title={r.reference + " · " + t(clientDeductionKinds[r.kind])} icon={ShieldAlert} initial={left(r) || r.id === id}>
            <div className="siteHead">
              <h3>
                {money(r.amountPaise)}
                <small>{r.description}</small>
              </h3>
              <DeductionState d={r} t={t} />
            </div>
            <Facts
              rows={[
                [t("Number of the client"), r.sourceNo],
                [t("Notice of"), fullDate(r.noticeOn)],
                [t("Expected on"), r.bill],
                [t("Levied by"), r.leviedBy],
                [t("Order of the authority"), r.orderNo],
                [t("Clause"), r.clause],
                [t("Extension of time asked"), r.extension && `${r.extension.reference} · ${r.extension.days} ${t("days")} · ${t(extensionStates[r.extension.state])}`],
                [t("Our hindrance days"), r.hindrance && <Days h={r.hindrance} t={t} />],
                [t("Entered by"), r.recordedBy],
                [t("Decided by"), r.decidedBy],
                [t("Reason"), r.decisionReason],
                [t("Decided in Safety"), r.penalty && r.penalty.no + " · " + t(r.penalty.word)],
              ]}
            />
            {r.penalty?.id && (
              <div className="siteButtons">
                <button type="button" className="siteView" onClick={() => go("/hse/penalties", "All", "", d.projectId, { client: r.penalty.id })}>
                  {t("Open in Safety")}
                </button>
              </div>
            )}
            {r.waits && d.can.decide && (
              <div className="siteButtons">
                {Object.entries(decisions)
                  .filter(([k]) => k !== "ASK_EXTENSION" || r.kind === "COMPENSATION_FOR_DELAY")
                  .map(([k, x]) => (
                    <button key={k} type="button" data-decide={k} onClick={() => show({ k, r })}>
                      {t(x.label)}
                    </button>
                  ))}
              </div>
            )}
            {r.waits && !d.can.decide && (
              <ApprovalProtocol docType={docType} docId={r.id} language={actor.language} onChange={refresh} summary={r.reference + " · " + money(r.amountPaise)} />
            )}
          </DeskSection>
        </section>
      ))}
      {form === "record" && <RecordForm {...{ actor, d, today, done, t }} close={() => show(null)} />}
      {form?.r && (
        <EntryForm
          title={t(decisions[form.k].label) + " · " + form.r.reference}
          press="Save the decision"
          close={() => show(null)}
          {...{ done, t }}
          save={(v, send) => send(`bill/client-deductions/${form.r.id}/decide`, { decision: form.k, reason: v.reason, version: form.r.version })}
        >
          <p className="siteNote">
            {t(
              {
                ACCEPT: "The amount becomes our cost in Accounts.",
                DISPUTE: "Nothing is posted. The dispute is followed with the certification of the bill.",
                ASK_EXTENSION: "The extension of time goes through the revision of the programme.",
              }[form.k],
            )}
          </p>
          <label>
            {t("Reason")}
            <textarea name="reason" rows={3} minLength={5} maxLength={500} required />
          </label>
        </EntryForm>
      )}
    </Shell>
  );
}
ClientDeductions.has = (d) => !!d.can && "expectedPaise" in d;
const extensionStates = { DRAFT: "Draft", SUBMITTED: "In approval", RETURNED: "Returned", APPROVED: "Approved", SUPERSEDED: "Superseded" };
function RecordForm({ actor, d, today, close, done, t }) {
  const c = d.choices,
    [kind, choose] = useState(c.penalties.length ? "PENALTY" : "QUALITY"),
    [penaltyId, pick] = useState(c.penalties[0]?.id ?? ""),
    [files, change] = useState([]),
    penalty = kind === "PENALTY" && c.penalties.find((p) => p.id === penaltyId),
    delay = kind === "COMPENSATION_FOR_DELAY";
  return (
    <EntryForm
      title={t("Enter a client deduction") + " · " + d.projectName}
      wide
      {...{ close, done, t }}
      save={async (v, send) =>
        send("bill/client-deductions", {
          projectId: d.projectId,
          ...(penalty
            ? { penaltyId }
            : { kind, sourceNo: v.sourceNo || undefined, noticeOn: v.noticeOn, amountPaise: paiseOf(v.amount), description: v.description }),
          ...(delay && { clause: v.clause, orderNo: v.orderNo, leviedBy: v.leviedBy, extensionId: v.extension || undefined }),
          expectedBillId: v.bill || undefined,
          fileId: await uploadPaper(actor, files, d.projectId),
        })
      }
    >
      <label>
        {t("What the client deducts")}
        <select value={kind} onChange={(e) => choose(e.target.value)} name="kind">
          {c.penalties.length > 0 && <option value="PENALTY">{t("Safety penalty from Safety")}</option>}
          {Object.entries(clientDeductionKinds)
            .filter(([k]) => k !== "COMPENSATION_FOR_DELAY" || c.delay)
            .map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
        </select>
      </label>
      {penalty ? (
        <>
          <label>
            {t("Penalty")}
            <select value={penaltyId} onChange={(e) => pick(e.target.value)}>
              {c.penalties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.reference + " · " + money(p.amountPaise)}
                </option>
              ))}
            </select>
          </label>
          <p className="siteNote">
            {penalty.words} · {fullDate(penalty.noticeOn)}
          </p>
        </>
      ) : (
        <>
          <label>
            {t("What it is for")}
            <textarea name="description" rows={2} maxLength={500} required />
          </label>
          <div className="sitePair">
            <label>
              {t("Amount")} (₹)
              <input name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" required />
            </label>
            <label>
              {t("Notice of")}
              <input name="noticeOn" type="date" max={today} required />
            </label>
          </div>
          <label>
            {t("Number of the client")}
            <input name="sourceNo" maxLength={60} />
          </label>
        </>
      )}
      {delay && (
        <>
          <div className="sitePair">
            <label>
              {t("Clause")}
              <input name="clause" maxLength={80} required />
            </label>
            <label>
              {t("Order of the authority")}
              <input name="orderNo" maxLength={80} required />
            </label>
          </div>
          <label>
            {t("Levied by")}
            <input name="leviedBy" maxLength={200} required />
          </label>
          <label>
            {t("Extension of time asked")}
            <select name="extension">
              <option value="">{t("None")}</option>
              {c.extensions.map((x) => (
                <option key={x.id} value={x.id}>
                  {`${x.reference} · ${x.days} ${t("days")} · ${t(extensionStates[x.state])}`}
                </option>
              ))}
            </select>
          </label>
          <div className="siteNote">
            {t("Our hindrance days")}
            <Days h={c.hindrance} t={t} />
          </div>
        </>
      )}
      <label>
        {t("Expected on the bill")}
        <select name="bill" defaultValue={c.bills.find((b) => b.state === "SUBMITTED")?.id ?? ""}>
          <option value="">{t("Not known yet")}</option>
          {c.bills.map((b) => (
            <option key={b.id} value={b.id}>
              {b.reference}
            </option>
          ))}
        </select>
      </label>
      <FilePick {...{ actor, files, change, t }} projectId={d.projectId} label="The client's document" many={false} />
    </EntryForm>
  );
}
