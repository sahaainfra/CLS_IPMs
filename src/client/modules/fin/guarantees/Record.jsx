// One guarantee or deposit: what stands on it, what it has to cover, the money beside it,
// its letters with their steps, and what happened. Money and papers are entered on a desk.
import { BookOpen, FileText, History, Printer, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { guaranteesPath, isDeposit, forms, directions, kinds, letterKinds, letterType, moneyKinds, moneyType, paperStates, words } from "../../../../shared/finGuarantees";
import { requestStates } from "../../../../shared/billGuarantees";
import { say } from "../../../../shared/words/say";
import { PrintSheet } from "../../../platform/print/PrintSheet";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { todayIST } from "../../../../shared/today";
import { useSend } from "../../qa/testParts";
import { fullDate } from "../words";
import { ActForm, AnswerForm, LetterForm, MoneyForm, SentForm } from "./forms";
import { askLabel, gText, Loaded, money, State, Word } from "./parts";
import "./guarantees.css";
const Facts = ({ rows, t }) => (
  <dl className="centreFacts guaFacts">
    {rows
      .filter(([, v]) => v)
      .map(([k, v]) => (
        <div key={k}>
          <dt>{t(k)}</dt>
          <dd>{v}</dd>
        </div>
      ))}
  </dl>
);
const Paper = ({ file, t }) =>
  file && (
    <a className="guaFile" href={file.url} target="_blank" rel="noreferrer">
      {t("Open the file")}
    </a>
  );
const open = { money: MoneyForm, letter: LetterForm, sent: SentForm, answer: AnswerForm, act: ActForm };
export function Record({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = gText(lang),
    phone = usePhone(),
    [version, refresh] = useState(0),
    [form, show] = useState(null),
    page = useServerData(true, "fin/guarantees/" + route.id, "", {}, "g" + version, true),
    reload = () => refresh((n) => n + 1),
    done = (answer) => {
      show(null);
      reload();
      if (answer?.link) go("/bill/guarantees", "All", answer.id, page.data.projectId ?? scope, { q: "requests" });
    },
    x = page.data,
    Form = form && open[form.kind];
  return (
    <div className="accPage guaPage">
      <PageHeader title={x ? x.number + " · " + t(kinds[x.kind]) : t("Guarantee")} parent={t("Guarantees and EMD")} glyph={<ShieldCheck />} t={t} back={() => go(guaranteesPath, "All", "", scope, route.q ? { q: route.q } : {})} />
      <Loaded of={page} t={t}>
        {() => (
          <div className="guaSplit" data-record={x.number} data-word={x.word}>
            <div className="guaCol">
              <About {...{ x, lang, phone, show, t }} />
              <Money {...{ x, actor, lang, phone, show, reload, t }} />
            </div>
            <div className="guaCol">
              <Letters {...{ x, actor, go, hasPath, lang, phone, show, reload, scope, t }} />
              <Happened {...{ x, lang, t }} />
            </div>
          </div>
        )}
      </Loaded>
      {Form && <Form {...form.with} {...{ actor, x, t, done }} today={todayIST()} close={() => show(null)} />}
    </div>
  );
}
const beforeWords = { COMPLETION: "Ends before the completion on {day}", DEFECTS: "Ends before the defects period does, {day}" };
function About({ x, lang, phone, show, t }) {
  const act = (name) => show({ kind: "act", with: { act: name } });
  return (
    <section className="accCard">
      <DeskSection title={t("Guarantee")} icon={ShieldCheck}>
        <div className="guaHead">
          <b className="postMoney">{money(x.amountPaise)}</b>
          <Word x={x} lang={lang} t={t} />
        </div>
        <Facts
          t={t}
          rows={[
            ["Direction", t(directions[x.direction])],
            ["Party", x.party],
            ["Contract, order or bid", x.about],
            ["Project", x.project ?? t("Head office")],
            ["Form", t(forms[x.form])],
            ["Number", x.instrument],
            ["Bank", [x.bank, x.branch].filter(Boolean).join(", ")],
            [isDeposit(x.form) ? "Paid on" : "Issued on", x.issuedOn && fullDate(x.issuedOn)],
            ["Expiry", x.validTo && !isDeposit(x.form) && [fullDate(x.validTo), x.daysLeft >= 0 && say(lang, "Expires in {n} days", { n: x.daysLeft })].filter(Boolean).join(" · ")],
            ["Claims until", x.claimUntil && fullDate(x.claimUntil)],
            ["Why", x.before && say(lang, beforeWords[x.before.what], { day: fullDate(x.before.on) })],
            ["Needed until", x.neededUntil && fullDate(x.neededUntil)],
            [x.purpose?.label, x.purpose && money(x.purpose.paise)],
            ["Missing", x.word === "SHORT" && money(x.coverPaise - x.amountPaise)],
            ["May be reduced to", x.reduceToPaise && x.word === "REDUCE" && money(x.reduceToPaise)],
            ["Purpose over", x.overReason],
            ["Scanned copy", x.file ? <Paper file={x.file} t={t} /> : !isDeposit(x.form) && <State tone="warn">{t("Copy is missing")}</State>],
          ]}
        />
        {x.claim && (
          <>
            <h3 className="guaSub">{t(x.claim.endedOn ? "Claim closed" : "Claim lodged")}</h3>
            <Facts
              t={t}
              rows={[
                ["Day", fullDate(x.claim.on)],
                ["Amount", money(x.claim.amountPaise)],
                ["Reason", x.claim.note],
                ["Letter of the claim", x.claim.file && <Paper file={x.claim.file} t={t} />],
                ["How it ended", x.claim.endedOn && fullDate(x.claim.endedOn) + " · " + x.claim.endNote],
              ]}
            />
          </>
        )}
        {!phone && (x.can.copy || x.can.claim || x.can.over) && (
          <div className="guaActs">
            {x.can.copy && (
              <button type="button" onClick={() => act("copy")}>
                {t(x.file ? "Replace the copy" : "Attach the copy")}
              </button>
            )}
            {x.can.claim && (
              <button type="button" onClick={() => act(x.claim && !x.claim.endedOn ? "claim-end" : "claim")}>
                {t(x.claim && !x.claim.endedOn ? "Close the claim" : "Record a claim")}
              </button>
            )}
            {x.can.over && (
              <button type="button" onClick={() => act("over")}>
                {t("Its purpose is over")}
              </button>
            )}
          </div>
        )}
      </DeskSection>
    </section>
  );
}
const stateTones = { APPROVED: "good", CLOSED: "good", DRAFT: "warn" };
const labels = { MARGIN: "Enter margin money", MARGIN_BACK: "Enter margin money back", COMMISSION: "Enter a commission", EMD_BACK: "Enter the refund", EMD_FORFEITED: "Record it as forfeited", EMD_TO_SECURITY: "Kept as security deposit" };
function Money({ x, actor, lang, phone, show, reload, t }) {
  if (x.direction !== "GIVEN") return null;
  const deposit = isDeposit(x.form);
  return (
    <section className="accCard" data-money={x.entries.length}>
      <DeskSection title={t("Money")} icon={BookOpen} count={x.entries.length}>
        <Facts
          t={t}
          rows={
            deposit
              ? [["Still with the client", x.emdLeftPaise !== null && money(x.emdLeftPaise)]]
              : [
                  ["Margin money blocked", money(x.marginPaise)],
                  ["Commission paid", money(x.commissionPaise)],
                  ["Paid in advance, still to spread", x.commissionPaise > 0 && money(x.entries.reduce((n, e) => n + (e.prepaidPaise ?? 0), 0))],
                ]
          }
        />
        {x.entries.map((e) => (
          <Entry key={e.id} {...{ x, e, actor, lang, phone, show, reload, t }} />
        ))}
        {x.charges.map((c) => (
          <div key={c.id} className="guaCharge" data-charge={c.bankRef}>
            <span>
              <b className="postMoney">{money(c.amountPaise)}</b>
              <small>{[t("Entered by Client billing"), fullDate(c.on), c.bankRef].join(" · ")}</small>
            </span>
            {!phone && x.can.money.includes("COMMISSION") && (
              <button type="button" onClick={() => show({ kind: "money", with: { kind: "COMMISSION", charge: c } })}>
                {t("Take it into the books")}
              </button>
            )}
          </div>
        ))}
        {!phone && x.can.money.length > 0 && (
          <div className="guaActs">
            {x.can.money.map((kind) => (
              <button key={kind} type="button" onClick={() => show({ kind: "money", with: { kind } })}>
                {t(labels[kind])}
              </button>
            ))}
          </div>
        )}
      </DeskSection>
    </section>
  );
}
function Entry({ x, e, actor, lang, phone, show, reload, t }) {
  const { busy, run, error } = useSend(t),
    change = () => show({ kind: "money", with: { kind: e.kind, old: e } }),
    withdraw = () => run((send) => send(`fin/guarantee-money/${e.id}/withdraw`, {}), reload);
  return (
    <div className="guaEntry" data-entry={e.reference} data-state={e.state}>
      <div className="guaHead">
        <span>
          <b>{t(moneyKinds[e.kind].label)}</b>
          <small>{[e.reference, fullDate(e.on)].join(" · ")}</small>
        </span>
        <span className="guaSum">
          <b className="postMoney">{money(e.amountPaise)}</b>
          <State tone={stateTones[e.state]}>{t(e.sentBack ? "Sent back" : paperStates[e.state])}</State>
        </span>
      </div>
      <Facts
        t={t}
        rows={[
          ["Our bank account", e.account],
          ["Bank reference (UTR)", e.bankRef],
          ["Period", e.firstDay && fullDate(e.firstDay) + " – " + fullDate(e.lastDay)],
          ["Rate for a year (%)", e.rateBp && (e.rateBp / 100).toFixed(2) + " %"],
          ["In the cost of the months", e.state === "APPROVED" && e.kind === "COMMISSION" && say(lang, "{taken} of {whole}", { taken: money(e.takenPaise), whole: money(e.amountPaise) })],
          ["Note", e.note],
          ["Sent back", e.sentBack],
          ["Made by", e.madeBy],
          ["Paper", e.file && <Paper file={e.file} t={t} />],
          ["In the books", e.state === "APPROVED" && (e.journal ?? t("Not posted yet"))],
        ]}
      />
      {error}
      {e.mine && e.state === "DRAFT" && !phone && (
        <div className="guaActs">
          <button type="button" className="primary" onClick={change}>
            {t("Correct and send again")}
          </button>
          <button type="button" disabled={busy} onClick={withdraw}>
            {t("Withdraw")}
          </button>
        </div>
      )}
      {e.state === "IN_APPROVAL" && <ApprovalProtocol docType={moneyType} docId={e.id} language={actor.language} onChange={reload} summary={x.number + " · " + t(moneyKinds[e.kind].label)} />}
    </div>
  );
}
const askFor = (x, kind) => ({ EXTEND: askLabel(x), RETURN: isDeposit(x.form) ? "Ask for the refund" : "Ask for its return", HANDBACK: "Return it to the party" })[kind];
function Letters({ x, actor, go, hasPath, lang, phone, show, reload, scope, t }) {
  return (
    <section className="accCard" data-letters={x.letters.length + x.requests.length}>
      <DeskSection title={t("Extension and return")} icon={FileText} count={x.letters.length + x.requests.length}>
        {!x.letters.length && !x.requests.length && <p className="accNote guaEmpty">{t("No letter yet")}</p>}
        {x.requests.map((r) => (
          <div key={r.id} className="guaCharge" data-request={r.reference}>
            <span>
              <b>{t(r.label)}</b>
              <small>{[r.reference, t(requestStates[r.state]), fullDate(r.madeOn)].join(" · ")}</small>
            </span>
            {hasPath("/bill/guarantees") && (
              <button type="button" onClick={() => go("/bill/guarantees", "All", r.id, x.projectId ?? scope, { q: "requests" })}>
                {t("Open")}
              </button>
            )}
          </div>
        ))}
        {x.letters.map((l) => (
          <Letter key={l.id} {...{ x, l, actor, lang, phone, show, reload, t }} />
        ))}
        {x.can.letters.length > 0 && (
          <div className="guaActs">
            {x.can.letters.map((kind) => (
              <button key={kind} type="button" className="primary" onClick={() => show({ kind: "letter", with: { kind } })}>
                {t(askFor(x, kind))}
              </button>
            ))}
          </div>
        )}
      </DeskSection>
    </section>
  );
}
function Letter({ x, l, actor, phone, show, reload, t }) {
  const { busy, run, error } = useSend(t),
    [printing, print] = useState(false),
    act = (path) => run((send) => send(`fin/guarantee-letters/${l.id}/${path}`, {}), reload),
    can = x.can.act;
  return (
    <div className="guaEntry" data-letter={l.reference} data-state={l.state}>
      <div className="guaHead">
        <span>
          <b>{t(letterKinds[l.kind])}</b>
          <small>{[l.reference, l.until && fullDate(l.until)].filter(Boolean).join(" · ")}</small>
        </span>
        <State tone={stateTones[l.state]}>{t(l.sentBack && l.state === "DRAFT" ? "Sent back" : paperStates[l.state])}</State>
      </div>
      <div className="guaText">
        <b>{l.text.to.name}</b>
        <b>{l.text.subject}</b>
        {l.text.paras.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
      <Facts
        t={t}
        rows={[
          ["Drafted by", l.madeBy],
          ["Sent back", l.sentBack],
          ["Our letter", l.sentOn && l.sentRef + " · " + fullDate(l.sentOn)],
          ["Answer", l.answeredOn && l.answerRef + " · " + fullDate(l.answeredOn)],
          ["Paper of the answer", l.answerFile && <Paper file={l.answerFile} t={t} />],
        ]}
      />
      {error}
      {l.state === "IN_APPROVAL" && <ApprovalProtocol docType={letterType} docId={l.id} language={actor.language} onChange={reload} summary={l.reference + " · " + l.text.subject} />}
      <div className="guaActs">
        {can && l.state === "DRAFT" && (
          <>
            <button type="button" className="primary" disabled={busy} onClick={() => act("submit")}>
              {t("Send for approval")}
            </button>
            <button type="button" onClick={() => show({ kind: "letter", with: { kind: l.kind, old: l } })}>
              {t("Change the letter")}
            </button>
          </>
        )}
        {can && l.state === "APPROVED" && (
          <button type="button" className="primary" onClick={() => show({ kind: "sent", with: { l } })}>
            {t("Record that it was sent")}
          </button>
        )}
        {can && l.state === "SENT" && !isDeposit(x.form) && !phone && (
          <button type="button" className="primary" onClick={() => show({ kind: "answer", with: { l } })}>
            {t("Record the answer")}
          </button>
        )}
        <button type="button" onClick={() => print(true)}>
          <Printer size={16} aria-hidden="true" />
          {t("Print the letter")}
        </button>
        {can && ["DRAFT", "APPROVED"].includes(l.state) && (
          <button type="button" disabled={busy} onClick={() => act("withdraw")}>
            {t("Withdraw")}
          </button>
        )}
      </div>
      {printing && <PrintSheet path={`fin/guarantee-letters/${l.id}/print`} fileName={l.reference + ".pdf"} language={actor.language} close={() => print(false)} t={t} plain />}
    </div>
  );
}
function Happened({ x, t }) {
  return (
    <section className="accCard" data-history={x.history.length}>
      <DeskSection title={t("History")} icon={History} count={x.history.length}>
        {!x.history.length && <p className="accNote guaEmpty">{t("Nothing is recorded yet")}</p>}
        <ol className="guaPast">
          {x.history.map((h, i) => (
            <li key={i}>
              <span>
                <b>{t(h.money ? moneyKinds[h.money].label : h.word ? words[h.word] : h.what)}</b>
                <small>{[fullDate(h.on), h.no].filter(Boolean).join(" · ")}</small>
              </span>
              {h.amountPaise && <b className="postMoney">{money(h.amountPaise)}</b>}
            </li>
          ))}
        </ol>
      </DeskSection>
    </section>
  );
}
