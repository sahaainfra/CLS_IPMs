// The certificates of the client (ERP-138): the list, and one of them line by line. The
// Project Manager accepts it or disputes a cut; nobody changes what the client wrote.
import { useEffect, useState } from "react";
import { BadgeCheck, FileText, FilePlus2, HandCoins, ListChecks, Route, Scale } from "lucide-react";
import { billsPath, clientDeductionKinds, clientSteps, deductionKinds, differenceReasons, trackerPath } from "../../../shared/bill";
import { certificateStates, certNewPath, certsPath, deductionReasons, disputeStates, matchWords } from "../../../shared/billCert";
import { invoicesPath } from "../../../shared/billInvoice";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm, FilePick, useSend } from "../qa/testParts";
import { Facts } from "../site/deskParts";
import { money, much } from "./bookParts";
import { Carried, day, Timeline, Wait } from "./certParts";
import { percent, PhoneLine, Register } from "./deductionParts";
import { certText } from "./certWords";
import { Tiles, uploadPaper } from "./raParts";
const State = ({ c, t }) => (
  <span className="siteState" data-state={c.state} data-tone={{ ACCEPTED: c.disputedPaise ? "warn" : "good", RETURNED: "bad", SUBMITTED: "warn" }[c.state]}>
    {c.stage === "CERTIFIED" ? t(c.disputedPaise && c.state === "ACCEPTED" ? "Accepted, a cut in dispute" : certificateStates[c.state]) : t(clientSteps[c.stage])}
  </span>
);
export const Match = ({ word, t }) => (
  <span className="siteState" data-match={word} data-tone={{ AS_EXPECTED: "good", NOT_EXPECTED: "bad" }[word]}>
    {t(matchWords[word])}
  </span>
);
export default function Certifications({ actor, go, route, scope }) {
  const t = certText(actor.language),
    project = scope && scope !== "all" ? scope : "";
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id]);
  return (
    <div className="sitePage bookPage cbPage certPage">
      {route.id ? <One key={route.id} {...{ actor, go, t }} id={route.id} scope={scope} /> : <List key={project} {...{ go, project, scope, t }} />}
    </div>
  );
}
function List({ go, project, scope, t }) {
  const [page, turn] = useState(1),
    { data: d, error } = useServerData(true, "bill/certifications", "", { projectId: project || "all", ...(page > 1 && { page }) }, "", true),
    open = (c) => go(certsPath, "All", c.id, c.projectId);
  return (
    <>
      <PageHeader title={t("Certifications")} parent={t("Certification and payments")} glyph={<BadgeCheck />} t={t} back={() => go(trackerPath, "All", "", scope)} />
      <div className="siteScroll siteList" data-certifications={d?.total ?? ""}>
        {!d ? (
          <Wait error={error} t={t} />
        ) : (
          <>
            {d.waiting.length > 0 && (
              <section className="siteCard" data-waiting={d.waiting.length}>
                <DeskSection title={t("Waiting for the client's paper")} icon={FilePlus2} count={d.waiting.length}>
                  <ul className="bookDays">
                    {d.waiting.map((b) => (
                      <li key={b.id} data-waits={b.reference}>
                        <span>
                          <b>{b.reference}</b>
                          <small>
                            {t(clientSteps[b.clientState])} · {t("Due")} {day(b.dueOn)}
                          </small>
                          <button type="button" className="siteView" onClick={() => go(certNewPath, "All", b.id, b.projectId)}>
                            {t("Record certification")}
                          </button>
                        </span>
                        <span className="bookFigure">
                          <b>{money(b.grossPaise)}</b>
                        </span>
                      </li>
                    ))}
                  </ul>
                </DeskSection>
              </section>
            )}
            <section className="siteCard">
              <Register
                name="certifications"
                empty="No paper of the client yet"
                rows={d.rows}
                keyOf={(c) => c.reference}
                columns={[
                  [
                    "Bill",
                    (c) => (
                      <>
                        <button type="button" className="rfiOpen" onClick={() => open(c)}>
                          {c.bill}
                        </button>
                        <small>{c.reference}</small>
                      </>
                    ),
                  ],
                  ["Step", (c) => t(clientSteps[c.stage])],
                  [
                    "Date",
                    (c) => (
                      <>
                        {day(c.on)}
                        <small>{c.byName}</small>
                      </>
                    ),
                  ],
                  ["Submitted", (c) => money(c.submittedPaise), true],
                  ["Certified", (c) => money(c.certifiedPaise), true],
                  ["State", (c) => <State c={c} t={t} />],
                ]}
                phoneRow={(c) => (
                  <PhoneLine
                    title={
                      <button type="button" className="siteView" onClick={() => open(c)}>
                        {c.bill}
                      </button>
                    }
                    small={[t(clientSteps[c.stage]) + " · " + day(c.on), c.byName]}
                    amount={c.certifiedPaise === null ? "" : money(c.certifiedPaise)}
                    state={<State c={c} t={t} />}
                  />
                )}
                t={t}
              />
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
            </section>
          </>
        )}
      </div>
    </>
  );
}
const certifiedOf = (l) => (l.kind === "STAGE" ? percent(l.difference?.certifiedBp ?? l.claimedBp) : l.unit ? much(l.difference?.certifiedMilli ?? l.thisMilli, l.unit) : null),
  claimedOf = (l) => (l.kind === "STAGE" ? percent(l.claimedBp) : l.unit ? much(l.thisMilli, l.unit) : null);
// Every line: submitted against certified, the difference and the client's reason.
export const LineRegister = ({ lines, tool = null, t }) => (
  <Register
    name="lines"
    empty="The bill has no lines in the ERP"
    rows={lines}
    keyOf={(l) => l.code ?? l.id}
    columns={[
      [
        "Item",
        (l) => (
          <>
            {[l.code, l.description].filter(Boolean).join(" · ")}
            {tool?.(l)}
          </>
        ),
      ],
      [
        "Submitted",
        (l) => (
          <>
            {money(l.amountPaise)}
            <small>{claimedOf(l)}</small>
          </>
        ),
        true,
      ],
      [
        "Certified",
        (l) => (
          <>
            {money(l.certifiedPaise)}
            <small>{certifiedOf(l)}</small>
          </>
        ),
        true,
      ],
      ["Difference", (l) => <b data-cut={l.amountPaise - (l.certifiedPaise ?? l.amountPaise)}>{money(l.amountPaise - (l.certifiedPaise ?? l.amountPaise))}</b>, true],
      ["Reason", (l) => l.difference && [t(differenceReasons[l.difference.reason]), l.difference.ncrNo, l.difference.note].filter(Boolean).join(" · ")],
    ]}
    phoneRow={(l) => (
      <>
        <span>
          <b>{[l.code, l.description].filter(Boolean).join(" · ")}</b>
          <small>
            {t("Submitted")} {money(l.amountPaise)} {claimedOf(l) && "· " + claimedOf(l)}
          </small>
          {l.difference && (
            <small data-tone="bad">
              {t("Difference")} {money(l.amountPaise - l.certifiedPaise)} · {[t(differenceReasons[l.difference.reason]), l.difference.ncrNo, l.difference.note].filter(Boolean).join(" · ")}
            </small>
          )}
          {tool?.(l)}
        </span>
        <span className="bookFigure">
          <b>{money(l.certifiedPaise)}</b>
          <small>{certifiedOf(l)}</small>
        </span>
      </>
    )}
    t={t}
  />
);
// The deductions of the contract with the client's own figure where it has another one,
// and what it took off besides.
export function TakenOff({ deductions, differences, clientDeductions, tool = null, more = null, t }) {
  const other = new Map(differences.map((d) => [d.key, d])),
    keyOf = (l) => l.key ?? l.kind + (l.sourceId ? ":" + l.sourceId : "") + (l.days ? ":" + l.days : ""),
    rows = [
      ...deductions.map((l) => ({ id: keyOf(l), name: t(deductionKinds[l.kind]), sign: l.sign, ours: l.amountPaise, theirs: other.get(keyOf(l))?.clientPaise ?? l.amountPaise, cut: other.get(keyOf(l)), word: other.has(keyOf(l)) ? "NOT_EXPECTED" : "AS_EXPECTED", line: l })),
      ...differences.filter((d) => !deductions.some((l) => keyOf(l) === d.key)).map((d) => ({ id: d.key, name: t(deductionKinds[d.kind]), sign: -1, ours: 0, theirs: d.clientPaise, cut: d, word: "NOT_EXPECTED", line: d })),
      ...clientDeductions.map((p, i) => ({ id: p.deductionId ?? "new-" + i, name: [p.sourceNo ?? p.reference, t(clientDeductionKinds[p.kind])].filter(Boolean).join(" · "), detail: p.description, sign: -1, ours: p.expectedPaise, theirs: p.amountPaise, word: p.word, penalty: p })),
    ],
    signed = (r) => (r.theirs ? (r.sign < 0 ? "− " : "+ ") : "") + money(r.theirs),
    why = (r) => r.cut && [t(deductionReasons[r.cut.reason]), r.cut.note].filter(Boolean).join(" · ");
  return (
    <section className="siteCard" data-taken={rows.length}>
      <DeskSection title={t("Client's deductions")} icon={HandCoins} count={rows.length}>
        <Register
          name="taken"
          empty="Nothing was taken off"
          rows={rows}
          keyOf={(r) => r.id}
          columns={[
            [
              "Deduction",
              (r) => (
                <>
                  {r.name}
                  {r.detail && <small>{r.detail}</small>}
                  {tool?.(r)}
                </>
              ),
            ],
            ["By the contract", (r) => money(r.ours), true],
            ["Of the client", signed, true],
            ["State", (r) => <Match word={r.word} t={t} />],
            ["Reason", (r) => why(r)],
          ]}
          phoneRow={(r) => (
            <>
              <span>
                <b>{r.name}</b>
                {r.detail && <small>{r.detail}</small>}
                {r.ours !== r.theirs && (
                  <small>
                    {t("By the contract")} {money(r.ours)}
                  </small>
                )}
                {why(r) && <small data-tone="bad">{why(r)}</small>}
                {tool?.(r)}
              </span>
              <span className="bookFigure">
                <b>{signed(r)}</b>
                <Match word={r.word} t={t} />
              </span>
            </>
          )}
          t={t}
        />
        {more}
      </DeskSection>
    </section>
  );
}
function One({ actor, go, id, scope, t }) {
  const phone = usePhone(),
    [version, bump] = useState(0),
    [form, open] = useState(""),
    { busy, run, error: refused } = useSend(t),
    { data: d, error } = useServerData(true, "bill/certifications/" + id, "", undefined, String(version), true),
    refresh = () => bump((n) => n + 1),
    done = () => (open(""), refresh()),
    head = (
      <PageHeader
        title={d ? d.bill.reference + " · " + t(d.stage === "CERTIFIED" ? "certification" : clientSteps[d.stage]) : t("Certification")}
        parent={t("Certifications")}
        glyph={<BadgeCheck />}
        t={t}
        back={() => go(certsPath, "All", "", scope)}
      />
    );
  if (!d)
    return (
      <>
        {head}
        <Wait error={error} t={t} />
      </>
    );
  const buttons = [
    d.can.check && (
      <button key="check" type="button" className="primary" onClick={() => open("check")}>
        {t("Pass it on")}
      </button>
    ),
    d.can.accept && (
      <button key="accept" type="button" className="primary" disabled={busy} onClick={() => run((send) => send(`bill/certifications/${id}/accept`, {}), refresh)}>
        {t("Accept")}
      </button>
    ),
    d.can.accept && d.cuts.length > 0 && (
      <button key="dispute" type="button" onClick={() => open("dispute")}>
        {t("Dispute")}
      </button>
    ),
    d.can.giveBack && (
      <button key="back" type="button" onClick={() => open("back")}>
        {t("Send back")}
      </button>
    ),
    d.can.submit && (
      <button key="submit" type="button" className="primary" disabled={busy} onClick={() => run((send) => send(`bill/certifications/${id}/submit`, {}), refresh)}>
        {t("Send for acceptance")}
      </button>
    ),
    d.can.again && (
      <button key="again" type="button" onClick={() => go(certNewPath, "All", d.billId, d.projectId)}>
        {t("Enter it again")}
      </button>
    ),
    d.can.decide && (
      <button key="decide" type="button" className="primary" onClick={() => open("decide")}>
        {t("Enter the decision")}
      </button>
    ),
  ].filter(Boolean);
  return (
    <>
      {head}
      <div className="siteScroll siteList" data-certification={d.reference} data-state={d.state}>
        <section className="siteCard">
          <DeskSection title={t("Steps of the client")} icon={Route}>
            <Timeline steps={d.timeline} go={go} projectId={d.projectId} t={t} />
          </DeskSection>
        </section>
        <section className="siteCard">
          <DeskSection title={t("The client's paper")} icon={FileText} summary={d.reference}>
            <div className="siteHead">
              <h3>
                {d.byName}
                <small>{fullDate(d.on)}</small>
              </h3>
              <State c={d} t={t} />
            </div>
            <Facts
              rows={[
                [t("Number of the document"), d.docRef],
                [t("Project"), d.projectName],
                [t("Note"), d.note],
              ]}
            />
            {d.bigDifference && d.state === "SUBMITTED" && (
              <p className="siteWarn" role="note">
                {t("The difference is above ₹1,00,000.00 or 2 %. The Billing Manager writes a note first.")}
              </p>
            )}
            {refused}
            <div className="siteButtons">
              {d.file && (
                <a className="siteView" href={d.file.url} target="_blank" rel="noreferrer">
                  {t("Open the client's paper")}
                </a>
              )}
              <button type="button" className="siteView" onClick={() => go(billsPath, "All", d.billId, d.projectId)}>
                {t("Open the bill")}
              </button>
              {d.invoice && (
                <button type="button" className="siteView" onClick={() => go(invoicesPath, "All", d.invoice.id, d.projectId)}>
                  {t("Tax invoice")} {d.invoice.reference}
                </button>
              )}
              {phone ? buttons.slice(2) : buttons}
            </div>
          </DeskSection>
        </section>
        {d.certifiedPaise !== null && (
          <>
            <Tiles
              list={[
                [t("Submitted"), money(d.submittedPaise)],
                [t("Certified"), money(d.certifiedPaise)],
                [t("Difference"), money(d.submittedPaise - d.certifiedPaise), d.submittedPaise > d.certifiedPaise ? "bad" : undefined],
                [t("Net certified"), money(d.netPaise)],
              ]}
            />
            <section className="siteCard">
              <DeskSection title={t("Item by item")} icon={ListChecks} count={d.lines.length}>
                <LineRegister lines={d.lines} t={t} />
                {d.earlier.map((x) => (
                  <p className="siteNote" key={x.code} data-earlier={x.code}>
                    {[x.code, money(x.claimedPaise), t("Certified") + " " + money(x.certifiedPaise), t(differenceReasons[x.reason]), x.note].join(" · ")}
                  </p>
                ))}
              </DeskSection>
            </section>
            <TakenOff deductions={d.deductions} differences={d.deductionDifferences} clientDeductions={d.clientDeductions} t={t} />
          </>
        )}
        {d.dispute && <Dispute x={d.dispute} t={t} />}
        <Carried {...{ actor, refresh, t }} rows={d.carried} projectId={d.projectId} can={d.can.clear} />
        {d.stage === "CERTIFIED" && !["RECORDED", "RETURNED"].includes(d.state) && d.source === "ERP" && (
          <section className="siteCard cbFlow">
            <DeskSection title={t("Acceptance")} icon={BadgeCheck}>
              <ApprovalProtocol key={version} docType={d.docType} docId={d.id} language={actor.language} onChange={refresh} quiet={d.can.giveBack} summary={t("Net certified") + " " + money(d.netPaise)} />
            </DeskSection>
          </section>
        )}
      </div>
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons.slice(0, 2)}</PhoneActionBar>}
      {form === "check" && (
        <EntryForm title={t("Pass it on") + " · " + d.bill.reference} press="Pass it on" close={() => open("")} {...{ done, t }} save={(v, send) => send(`bill/certifications/${id}/check`, { note: v.note || undefined })}>
          <label>
            {t("Note for the Project Manager")}
            <textarea name="note" rows={3} minLength={d.bigDifference ? 5 : 0} maxLength={500} required={d.bigDifference} />
          </label>
        </EntryForm>
      )}
      {form === "back" && (
        <EntryForm title={t("Send back") + " · " + d.bill.reference} press="Send back" close={() => open("")} {...{ done, t }} save={(v, send) => send(`bill/certifications/${id}/return`, { reason: v.reason })}>
          <p className="siteNote">{t("The Quantity Surveyor enters it again from the client's paper.")}</p>
          <label>
            {t("Reason")}
            <textarea name="reason" rows={3} minLength={5} maxLength={500} required />
          </label>
        </EntryForm>
      )}
      {form === "dispute" && <DisputeForm {...{ d, done, t }} close={() => open("")} />}
      {form === "decide" && <DecisionForm {...{ actor, d, done, t }} close={() => open("")} />}
    </>
  );
}
const cutName = (l, t) => [l.code, l.words, l.kind && t(deductionKinds[l.kind]), l.clientKind && !l.words && t(clientDeductionKinds[l.clientKind])].filter(Boolean).join(" · ");
const Dispute = ({ x, t }) => (
  <section className="siteCard" data-dispute={x.reference} data-state={x.state}>
    <DeskSection title={t("Dispute") + " " + x.reference} icon={Scale}>
      <div className="siteHead">
        <h3>
          {money(x.amountPaise)}
          <small>{x.reason}</small>
        </h3>
        <span className="siteState" data-tone={{ WON: "good", LOST: "bad", OPEN: "warn" }[x.state]}>
          {t(disputeStates[x.state])}
        </span>
      </div>
      <Facts
        rows={[
          [t("Clause"), x.clause],
          [t("Who decides it"), x.authority],
          [t("Opened"), fullDate(x.openedOn) + " · " + x.by],
          [t("Decided on"), x.decidedOn && [fullDate(x.decidedOn), x.decidedRef].filter(Boolean).join(" · ")],
          [t("Decided for us"), x.wonPaise === null ? null : money(x.wonPaise)],
        ]}
      />
      <ul className="bookDays">
        {x.lines.map((l) => (
          <li key={l.key}>
            <PhoneLine title={cutName(l, t)} small={[l.won !== undefined && t(l.won ? "Decided for us" : "Decided against us")]} amount={money(l.amountPaise)} />
          </li>
        ))}
      </ul>
    </DeskSection>
  </section>
);
const picked = (v, name) => Object.keys(v).filter((k) => k.startsWith(name + ":")).map((k) => k.slice(name.length + 1));
const Cuts = ({ lines, name, legend, all, t }) => (
  <fieldset className="certPick">
    <legend>{t(legend)}</legend>
    {lines.map((l) => (
      <label key={l.key}>
        <input type="checkbox" name={name + ":" + l.key} defaultChecked={all} />
        <span>{cutName(l, t)}</span>
        <b>{money(l.amountPaise)}</b>
      </label>
    ))}
  </fieldset>
);
const DisputeForm = ({ d, close, done, t }) => (
  <EntryForm
    title={t("Dispute") + " · " + d.bill.reference}
    press="Dispute and take the rest"
    wide
    {...{ close, done, t }}
    save={(v, send) => send(`bill/certifications/${d.id}/dispute`, { keys: picked(v, "cut"), clause: v.clause, authority: v.authority, reason: v.reason })}
  >
    <p className="siteNote">{t("What the client certified is booked now. The cuts that you choose stay open until they are decided.")}</p>
    <Cuts lines={d.cuts} name="cut" legend="What we dispute" all={d.cuts.length === 1} t={t} />
    <div className="sitePair">
      <label>
        {t("Clause of the contract")}
        <input name="clause" maxLength={120} required defaultValue={d.clause?.clause ?? ""} />
      </label>
      <label>
        {t("Who decides it")}
        <input name="authority" maxLength={200} required />
      </label>
    </div>
    {d.clause?.rule && <p className="siteNote">{d.clause.rule}</p>}
    <label>
      {t("Reason")}
      <textarea name="reason" rows={3} minLength={10} maxLength={1000} required />
    </label>
  </EntryForm>
);
function DecisionForm({ actor, d, close, done, t }) {
  const [files, change] = useState([]);
  return (
    <EntryForm
      title={t("Enter the decision") + " · " + d.dispute.reference}
      wide
      {...{ close, done, t }}
      save={async (v, send) =>
        send(`bill/disputes/${d.dispute.id}/decide`, { wonKeys: picked(v, "won"), on: v.on, ref: v.ref || undefined, version: d.dispute.version, fileId: await uploadPaper(actor, files, d.projectId) })
      }
    >
      <Cuts lines={d.dispute.lines} name="won" legend="Decided for us" all={false} t={t} />
      <p className="siteNote">{t("What is not ticked is decided against us.")}</p>
      <div className="sitePair">
        <label>
          {t("Date")}
          <input name="on" type="date" max={d.today} required />
        </label>
        <label>
          {t("Number of the document")}
          <input name="ref" maxLength={80} />
        </label>
      </div>
      <FilePick {...{ actor, files, change, t }} projectId={d.projectId} label="The decision on paper" many={false} />
    </EntryForm>
  );
}
