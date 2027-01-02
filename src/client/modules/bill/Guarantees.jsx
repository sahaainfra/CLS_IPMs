// Guarantees and retention (ERP-140): how much of our money is with the client and when it
// comes back, every guarantee that we gave with its word and its next step, and the letters
// about both. A phone reads; the letters are made on a desk.
import { useState } from "react";
import { FileClock, FileText, Landmark, Plus, Printer, ShieldCheck } from "lucide-react";
import { guaranteeKinds, guaranteeTones, guaranteeWords, isRelease, releaseParts, requestKinds, requestOpen, requestStates } from "../../../shared/billGuarantees";
import { fullDate } from "../../../shared/longDate";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { useSend } from "../qa/testParts";
import { Facts as AllFacts } from "../site/deskParts";
import { money, monthName } from "./bookParts";
import { percent, PhoneLine, Register } from "./deductionParts";
import { AnswerForm, ChargeForm, CompleteForm, GuaranteeForm, LetterForm, ReceiptForm, ReleaseForm, SentForm } from "./guaranteeForms";
import "./guarantees.css";
import { raText } from "./raWords";
// Only what is known of this one.
const Facts = ({ rows }) => <AllFacts rows={rows.filter(([, value]) => value)} />;
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? "");
export const Word = ({ word, t }) => (
  <span className="siteState" data-state={word} data-tone={{ good: "good", bad: "bad" }[guaranteeTones[word]]}>
    {t(guaranteeWords[word])}
  </span>
);
export default function GuaranteesPage({ actor, go, route, scope }) {
  const t = raText(actor.language),
    project = scope && scope !== "all" ? scope : "",
    [version, bump] = useState(0),
    [form, show] = useState(null),
    { data, error } = useServerData(true, "bill/guarantees", "", { projectId: project || "all" }, "g" + version, true),
    refresh = () => bump((n) => n + 1),
    phone = usePhone(),
    list = data?.projects ?? [],
    give = list.filter((p) => p.can.manage);
  return (
    <div className="sitePage bookPage cbPage">
      <PageHeader title={t("Guarantees and retention")} parent={t("Client billing")} glyph={<ShieldCheck />} t={t} back={() => go("/home", "All", "", scope)} />
      {!data ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <div className="siteScroll siteList" data-guarantees={list.length}>
          <WithClient {...{ list, phone, show, t }} />
          <Given {...{ actor, list, phone, show, t }} first={route.id} />
          <Letters {...{ actor, list, phone, show, refresh, t }} docType={data.docType} first={route.id} />
          {!phone && give.length > 0 && (
            <div className="siteButtons">
              <button type="button" onClick={() => show({ kind: "new", projects: give })}>
                <Plus size={16} aria-hidden="true" />
                {t("Enter a guarantee")}
              </button>
            </div>
          )}
        </div>
      )}
      {form && <Form {...{ actor, form, show, t }} today={data.today} close={() => show(null)} done={() => (show(null), refresh())} />}
    </div>
  );
}
const forms = { new: GuaranteeForm, letter: LetterForm, release: ReleaseForm, sent: SentForm, answer: AnswerForm, receipt: ReceiptForm, complete: CompleteForm, charge: ChargeForm };
function Form({ form, show, actor, close, t, ...more }) {
  if (form.kind === "view") return <View {...{ form, show, actor, close, t }} />;
  const One = forms[form.kind];
  return <One {...form} {...{ actor, close, t }} {...more} />;
}
// ---------- the money with the client ----------
// One line for each part that comes back: how much of it, when, and against what.
const expectedWords = (x, t) =>
  x.kind === "WITHHELD"
    ? x.lost
      ? fill(t("{no} withheld: completed late, not given back"), { no: x.no })
      : x.on
        ? fill(t("{no} withheld: with the completion in time, {day}"), { no: x.no, day: fullDate(x.on) })
        : fill(t("{no} withheld: when the client agrees"), { no: x.no })
    : x.part === null
      ? t(x.kind === "RETENTION" ? "Retention: the contract does not say when" : "Security deposit: the contract does not say when")
      : [
          fill(t(x.kind === "RETENTION" ? "Retention {share}" : "Security deposit {share}"), { share: percent(x.bp) }),
          t(releaseParts[x.part]).toLowerCase(),
          x.on && fullDate(x.on),
          x.inExchange && t("against a bank guarantee"),
        ]
          .filter(Boolean)
          .join(" · ");
const dash = (paise) => (paise ? money(paise) : "—"),
  askable = (p) =>
    p.can.manage
      ? [p.money.retention, p.money.security].filter((x) => x?.release.duePaise > 0 && !p.requests.some((r) => r.kind === x.kind && requestOpen.includes(r.state)))
      : [];
function WithClient({ list, phone, show, t }) {
  const sum = (pick) => list.reduce((n, p) => n + (pick(p.money) ?? 0), 0),
    total = sum((m) => m.totalPaise),
    expected = (p) => (
      <ul className="cgWhen">
        {p.money.expected.map((x, i) => (
          <li key={i} data-met={x.met}>
            {expectedWords(x, t)}
            {p.money.expected.length > 1 && <b>{money(x.amountPaise)}</b>}
          </li>
        ))}
        {!p.money.expected.length && <li>{t("The client keeps nothing")}</li>}
      </ul>
    ),
    release = (p) =>
      !phone &&
      askable(p).map((x) => (
        <button key={x.kind} type="button" className="siteView" onClick={() => show({ kind: "release", p, x })}>
          {t(x.kind === "RETENTION" ? "Ask for the retention" : "Ask for the deposit")}
        </button>
      ));
  return (
    <section className="siteCard" data-with-client={total}>
      <DeskSection title={t("Money with the client")} icon={Landmark}>
        <Register
          name="money"
          empty="The client keeps nothing"
          rows={list}
          keyOf={(p) => p.projectId}
          columns={[
            ["Project", (p) => p.projectName],
            ["Retention", (p) => dash(p.money.retention?.heldPaise), true],
            ["Security deposit", (p) => dash(p.money.security?.heldPaise), true],
            ["Withheld", (p) => dash(p.money.withheldPaise), true],
            [
              "Release expected",
              (p) => (
                <>
                  {expected(p)}
                  {release(p)}
                </>
              ),
            ],
          ]}
          phoneRow={(p) => (
            <div className="cgPhone">
              <PhoneLine
                title={p.projectName}
                small={[
                  p.money.retention?.heldPaise && t("Retention") + " " + money(p.money.retention.heldPaise),
                  p.money.security?.heldPaise && t("Security deposit") + " " + money(p.money.security.heldPaise),
                  p.money.withheldPaise && t("Withheld") + " " + money(p.money.withheldPaise),
                ]}
                amount={money(p.money.totalPaise)}
              />
              {expected(p)}
            </div>
          )}
          t={t}
        />
        <p className="bookSum" data-total="money">
          <span>{t("Total with the client")}</span>
          <span>{money(total)}</span>
        </p>
      </DeskSection>
    </section>
  );
}
// ---------- the guarantees ----------
const nameOf = (x, t) => (x.number === guaranteeKinds[x.kind] || x.number.startsWith(guaranteeKinds[x.kind]) ? t(guaranteeKinds[x.kind]) + x.number.slice(guaranteeKinds[x.kind].length) : t(guaranteeKinds[x.kind]));
const numberOf = (x) => (x.number.startsWith(guaranteeKinds[x.kind]) ? null : x.number);
// What to do next, and why.
export function nextWords(x, t, language) {
  const reduce =
    x.reduceToPaise && fill(t(x.reductionOn ? "To {amount}" : "Hint only: to {amount} (the option is off)"), { amount: money(x.reduceToPaise) });
  return [
    x.request ? fill(t("{no} is on its way"), { no: x.request.reference }) : null,
    x.before && !x.request && t("Ask the bank for an extension"),
    x.before && fill(t(x.before.what === "COMPLETION" ? "Ends before the completion on {day}" : "Ends before the defects period does, {day}"), { day: fullDate(x.before.on) }),
    x.word === "EXPIRING" && fill(t("Ends in {n} days"), { n: x.daysLeft }),
    x.word === "ENDED" && t("No bill leaves until it is extended"),
    x.word === "CAN_RETURN" && t("Its purpose is over: ask for the original"),
    x.word === "NO_DATE" && t("Enter the last day"),
    reduce,
    x.advanceUntil && fill(t("By the billing plan the advance lasts until {month}"), { month: monthName(x.advanceUntil, language) }),
  ].filter(Boolean);
}
const asks = { RENEW: "Ask for an extension", REDUCE: "Ask for the reduction", RETURN: "Ask for its return" };
function Given({ actor, list, phone, show, t, first }) {
  const rows = list.flatMap((p) => p.rows.map((x) => ({ ...x, p }))).sort((a, b) => Number(!weight[a.word]) - Number(!weight[b.word]) || (weight[a.word] ?? 9) - (weight[b.word] ?? 9)),
    back = list.flatMap((p) => p.returned.map((x) => ({ ...x, p }))),
    words = (x) => nextWords(x, t, actor.language),
    under = (x) => [list.length > 1 && x.p.projectName, numberOf(x)].filter(Boolean).join(" · ");
  return (
    <>
      <section className="siteCard" data-given={rows.length}>
        <DeskSection title={t("Guarantees")} icon={ShieldCheck} count={rows.length}>
          <Register
            name="guarantees"
            empty="No guarantee is recorded"
            rows={rows}
            keyOf={(x) => x.p.projectId + "/" + x.number}
            columns={[
              [
                "Guarantee",
                (x) => (
                  <>
                    {nameOf(x, t)}
                    <small>{under(x)}</small>
                    <button type="button" className="siteView" aria-label={t("Details") + " " + x.number} aria-current={x.id === first || undefined} onClick={() => show({ kind: "view", p: x.p, x })}>
                      {t("Details")}
                    </button>
                  </>
                ),
              ],
              ["Bank", (x) => x.bank ?? "—"],
              ["Amount", (x) => money(x.amountPaise), true],
              ["Valid to", (x) => <span className="cgDay">{fullDate(x.validTo)}</span>],
              ["State", (x) => <Word word={x.word} t={t} />],
              [
                "Next step",
                (x) => (
                  <ul className="cgWhen">
                    {words(x).map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                ),
              ],
            ]}
            phoneRow={(x) => (
              <PhoneLine
                title={nameOf(x, t)}
                small={[under(x), [x.bank, t("Valid to") + " " + fullDate(x.validTo)].filter(Boolean).join(" · "), ...words(x)]}
                amount={money(x.amountPaise)}
                state={<Word word={x.word} t={t} />}
              />
            )}
            t={t}
          />
        </DeskSection>
      </section>
      {back.length > 0 && !phone && (
        <section className="siteCard" data-returned={back.length}>
          <DeskSection title={t("Returned guarantees")} icon={FileText} count={back.length} initial={false}>
            <Register
              name="returned"
              empty=""
              rows={back}
              keyOf={(x) => x.id}
              columns={[
                ["Guarantee", (x) => (<>{nameOf(x, t)}<small>{under(x)}</small></>)],
                ["Bank", (x) => x.bank ?? "—"],
                ["Amount", (x) => money(x.amountPaise), true],
                ["Returned on", (x) => fullDate(x.returnedOn)],
              ]}
              phoneRow={() => null}
              t={t}
            />
          </DeskSection>
        </section>
      )}
    </>
  );
}
const weight = { ENDED: 1, EXTENSION_NEEDED: 2, EXPIRING: 3, NO_DATE: 4, CAN_RETURN: 5, CAN_REDUCE: 6 };
const Paper = ({ file, t }) =>
  file ? (
    <a className="siteView" href={file.url} target="_blank" rel="noreferrer">
      {t("Open the file")}
    </a>
  ) : null;
// One guarantee with everything that is known of it, and what can be asked for.
function View({ actor, form: { p, x }, show, close, t }) {
  return (
    <Overlay title={nameOf(x, t) + " · " + p.projectName} close={close} t={t}>
      <div className="siteForm cgView">
        <div className="siteHead">
          <h3>
            {money(x.amountPaise)}
            <small>{[x.bank, numberOf(x)].filter(Boolean).join(" · ")}</small>
          </h3>
          <Word word={x.word} t={t} />
        </div>
        <Facts
          rows={[
            [t("Asked by the contract"), x.term],
            [t("First day"), x.issuedOn && fullDate(x.issuedOn)],
            [t("Valid to"), fullDate(x.validTo)],
            [t("Claims until"), x.claimUntil && fullDate(x.claimUntil)],
            [t("Completion"), fullDate(p.dates.completedOn ?? p.dates.completionOn)],
            [t("End of the defects period"), p.dates.defectsEndOn && fullDate(p.dates.defectsEndOn)],
            [t("Advance outstanding"), x.kind === "ADVANCE" && money(p.advance.outstandingPaise)],
            [t("To be covered"), x.kind === "ADVANCE" && p.advance.neededPaise !== null && percent(p.advance.coverBp) + " · " + money(p.advance.neededPaise)],
            [t("Bank charges"), x.chargesPaise > 0 && money(x.chargesPaise)],
            [t("Next step"), nextWords(x, t, actor.language).join(". ")],
            [t("Paper of the bank"), x.file && <Paper file={x.file} t={t} />],
          ]}
        />
        {p.can.manage && (
          <div className="siteButtons">
            {x.next.map((kind, i) => (
              <button key={kind} type="button" className={i ? undefined : "primary"} onClick={() => show({ kind: "letter", ask: kind, p, x })}>
                {t(asks[kind])}
              </button>
            ))}
            <button type="button" onClick={() => show({ kind: "complete", p, x })}>
              {t("Complete the details")}
            </button>
            <button type="button" onClick={() => show({ kind: "charge", p, x })}>
              {t("Enter bank charges")}
            </button>
          </div>
        )}
      </div>
    </Overlay>
  );
}
// ---------- the letters ----------
function Letters({ actor, list, docType, phone, show, refresh, t, first }) {
  const rows = list.flatMap((p) => p.requests.map((r) => ({ r, p })));
  return (
    <section className="siteCard" data-letters={rows.length}>
      <DeskSection title={t("Letters and releases")} icon={FileClock} count={rows.length}>
        {!rows.length && (
          <p className="siteNote" role="status">
            {t("No letter is on its way. The ERP drafts a release when the contract gives the money back.")}
          </p>
        )}
        {rows.map(({ r, p }) => (
          <Letter key={r.id} {...{ actor, r, p, docType, phone, show, refresh, t }} initial={r.id === first || !["CLOSED", "WITHDRAWN"].includes(r.state)} />
        ))}
      </DeskSection>
    </section>
  );
}
const tones = { APPROVED: "good", RELEASED: "good", CLOSED: "good" };
function Letter({ actor, r, p, docType, phone, show, refresh, initial, t }) {
  const [printing, print] = useState(false),
    { busy, run, error } = useSend(t),
    act = (path) => run((send) => send(`bill/guarantee-requests/${r.id}/${path}`, {}), refresh),
    release = isRelease(r.kind),
    can = phone ? {} : p.can;
  return (
    <section className="cgLetter" data-letter={r.reference} data-state={r.state}>
      <DeskSection title={r.reference + " · " + t(requestKinds[r.kind])} icon={FileText} initial={initial}>
        <div className="siteHead">
          <h3>
            {r.amountPaise ? money(r.amountPaise) : r.until ? t("Until") + " " + fullDate(r.until) : t("The original")}
            <small>{[p.projectName, r.guaranteeKind && !release && t(guaranteeKinds[r.guaranteeKind]), r.part && t(releaseParts[r.part])].filter(Boolean).join(" · ")}</small>
          </h3>
          <span className="siteState" data-state={r.state} data-tone={tones[r.state]}>
            {t(requestStates[r.state])}
          </span>
        </div>
        <Facts
          rows={[
            [t("To"), r.letter.to.name],
            [t("Subject"), r.letter.subject],
            [t("Guarantee in exchange"), release && r.guarantee],
            [t("Before"), r.before && [money(r.before.amountPaise), r.before.validTo && fullDate(r.before.validTo)].filter(Boolean).join(" · ")],
            [t("Drafted by"), r.madeBy],
            [t("Sent back"), r.sentBack],
            [t("Our letter"), r.sentOn && r.sentRef + " · " + fullDate(r.sentOn)],
            [t("Answer"), r.answeredOn && r.answerRef + " · " + fullDate(r.answeredOn)],
            [t("Released"), r.releasedPaise && money(r.releasedPaise)],
            ...r.receipts.map((x) => [x.reference, money(x.amountPaise) + " · " + fullDate(x.receivedOn) + " · " + t(x.state === "APPROVED" ? "Received" : "In approval")]),
            [t("Completion certificate"), r.certificate && <Paper file={r.certificate} t={t} />],
            [t("Paper of the answer"), r.answerFile && <Paper file={r.answerFile} t={t} />],
          ]}
        />
        <div className="cgText">
          {r.letter.paras.map((text, i) => (
            <p key={i}>{text}</p>
          ))}
        </div>
        {r.state === "IN_APPROVAL" && <ApprovalProtocol docType={docType} docId={r.id} language={actor.language} onChange={refresh} summary={r.reference + " · " + t(requestKinds[r.kind])} />}
        {error}
        <div className="siteButtons">
          {can.manage && r.state === "DRAFT" && (
            <>
              <button type="button" className="primary" disabled={busy} onClick={() => act("submit")}>
                {t("Send for approval")}
              </button>
              <button type="button" disabled={busy} onClick={() => show({ kind: release ? "release" : "letter", ask: r.kind, p, r, x: release ? p.money[r.kind === "RETENTION" ? "retention" : "security"] : p.rows.find((g) => g.id === r.guaranteeId) })}>
                {t("Change the letter")}
              </button>
            </>
          )}
          {can.send && r.state === "APPROVED" && (
            <button type="button" className="primary" onClick={() => show({ kind: "sent", r })}>
              {t("Record that it was sent")}
            </button>
          )}
          {can.manage && r.state === "SENT" && (
            <button type="button" className="primary" onClick={() => show({ kind: "answer", r, p })}>
              {t("Record the answer")}
            </button>
          )}
          {can.receive && r.openPaise > 0 && (
            <button type="button" className="primary" onClick={() => show({ kind: "receipt", r })}>
              {t("Record the receipt")}
            </button>
          )}
          <button type="button" onClick={() => print(true)}>
            <Printer size={16} aria-hidden="true" />
            {t("Print the letter")}
          </button>
          {can.manage && ["DRAFT", "APPROVED"].includes(r.state) && (
            <button type="button" disabled={busy} onClick={() => act("withdraw")}>
              {t("Withdraw")}
            </button>
          )}
        </div>
      </DeskSection>
      {printing && <PrintSheet path={`bill/guarantee-requests/${r.id}/print`} fileName={r.reference + ".pdf"} language={actor.language} close={() => print(false)} t={t} plain />}
    </section>
  );
}
