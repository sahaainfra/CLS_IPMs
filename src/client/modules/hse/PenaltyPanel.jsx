// The penalty on the page of an observation: the amount that the server works out, what
// the engineer proposes, the steps, the debit note, the warning letter, the worker of the
// third time, and our own arrangement at the cost of the party.
import { useState } from "react";
import { Gavel, HardHat, UserX } from "lucide-react";
import { penaltyType, ruleUnits } from "../../../shared/hse";
import { arrangementType, costKinds } from "../../../shared/hsePenalties";
import { debitPath } from "../../../shared/debitNotes";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { EntryForm } from "../qa/testParts";
import { Reason } from "../qa/testForms";
import { amount, Facts, rupees, shortDay } from "../site/deskParts";
import { milliOf } from "./checkParts";
import { Agree, DemoRate, LetterButton, NoteWord, paise, PenaltiesOff, PenaltyWord, StepForm, timeWord, typed, workingWords } from "./penaltyParts";
/** @param {{d:any,go:any,refresh:()=>void,language:string,t:any}} props */
export function PenaltyPanel({ d, go, refresh, language, t }) {
  const [doing, act] = useState(null),
    [version, bump] = useState(0),
    p = d.penalty,
    own = useServerData(!!p && !!d.party, `hse/observations/${d.id}/arrangement`, "", undefined, String(version), true).data,
    close = () => act(null),
    props = {
      t,
      close,
      done: () => {
        close();
        bump((n) => n + 1);
        refresh();
      },
    };
  // A record without a rule and without a recovery has nothing to say here.
  const priced = p && (d.ruleCode || p.state !== "NONE"),
    w = p?.working,
    noted = p && { debitNote: p.debitNote, debitNoteState: p.debitNoteState };
  return (
    <>
      {(priced || d.letter) && (
        <section className="siteCard" data-penalty={p?.state ?? "LETTER"}>
          <DeskSection title={t(priced ? "Penalty" : "Warning")} icon={Gavel}>
            {priced && !p.on && <PenaltiesOff t={t} />}
            {priced && (p.on || p.state !== "NONE") && (
              <>
                <p className="penaltyAmount" data-amount={p.approvedPaise ?? p.proposedPaise ?? w?.amountPaise}>
                  <strong>{rupees(p.approvedPaise ?? p.proposedPaise ?? w?.amountPaise ?? 0)}</strong>
                  {w && <span>{workingWords(w, t)}</span>}
                  {w?.demoRate && !w.warning && <DemoRate t={t} />}
                </p>
                <Facts
                  rows={[
                    [t("Instance"), w && timeWord(w.instance, t)],
                    [t("Rate from"), w && !w.warning ? t(w.from === "WORK_ORDER" ? "Table of the work order" : "Penalty schedule") : null],
                    [t("By the schedule"), w && p.proposedPaise !== null && p.proposedPaise !== w.amountPaise ? rupees(w.amountPaise) : null],
                    [t("Reason"), w?.reason],
                    [t("Sent back"), p.sentBack],
                    [t("Bill"), p.bill],
                  ]}
                />
                <p className="hseChips checkPapers">
                  {!w?.warning && <PenaltyWord x={{ penaltyState: p.state, waitingWith: p.waitingWith }} t={t} />}
                  <NoteWord x={noted} t={t} />
                </p>
                {w?.reinduct && <p className="siteNote">{t("The third time: the worker takes the induction again.")}</p>}
              </>
            )}
            {d.letter && !priced && <p className="siteNote">{t("This is a written warning to the party. It has no amount.")}</p>}
            <div className="siteButtons">
              {p?.can.propose && (
                <button type="button" className="primary" data-do="propose" onClick={() => act({ k: "propose" })}>
                  {t(p.state === "SENT_BACK" ? "Propose again" : "Propose the penalty")}
                </button>
              )}
              {p?.can.decide && <Agree act={act} k="penalty" x={d} t={t} />}
              {p?.debitNote && go && (
                <button type="button" onClick={() => go(debitPath, "All", p.debitNote, d.projectId)}>
                  {t("Open the debit note")}
                </button>
              )}
              {d.letter && <LetterButton id={d.letter.id} reference={d.reference} language={language} t={t} />}
            </div>
            {p && d.ruleCode && p.state !== "NONE" && <ApprovalProtocol key={d.version} quiet docType={penaltyType} docId={d.id} language={language} />}
            <p className="siteNote">{t("The party pays, never the wage of a worker.")}</p>
          </DeskSection>
        </section>
      )}
      {d.removals.length > 0 && (
        <section className="siteCard" data-removals={d.removals.length}>
          <DeskSection title={t("Removal list")} icon={UserX} count={d.removals.length}>
            {d.removals.map((x) => (
              <div key={x.id} className="checkItem" data-removal={x.state}>
                <div className="hseRow">
                  <span>
                    <b>{[x.code, x.name].filter(Boolean).join(" · ")}</b>
                    <small>
                      {x.rule} × {x.times}
                    </small>
                    {x.sentBack && <small>{x.sentBack}</small>}
                  </span>
                  <span className="siteState" data-tone={x.state === "APPROVED" ? "bad" : undefined}>
                    {x.state === "WAITING" && x.with.length ? `${t("Waiting")}: ${x.with.join(", ")}` : t(x.stateWord)}
                  </span>
                </div>
                {x.canDecide && (
                  <div className="siteButtons">
                    <Agree act={act} k="removal" x={x} t={t} />
                  </div>
                )}
              </div>
            ))}
            <p className="siteNote">{t("After approval the gate refuses the worker until a new induction and the yes of the Safety Manager.")}</p>
          </DeskSection>
        </section>
      )}
      {(own?.arrangement || own?.can.arrange) && (
        <section className="siteCard" data-arrangement={own.arrangement?.state ?? "NONE"}>
          <DeskSection title={t("Done by us at their cost")} icon={HardHat}>
            {own.arrangement ? <Arrangement x={own.arrangement} t={t} /> : <p className="siteNote">{t("The party did not act in its time. What it costs us to make it safe comes back with a debit note.")}</p>}
            <div className="siteButtons">
              {own.can.arrange && (
                <button type="button" data-do="arrange" onClick={() => act({ k: "arrange" })}>
                  {t(own.arrangement ? "Send again" : "Enter what it cost")}
                </button>
              )}
              {own.arrangement?.canDecide && <Agree act={act} k="arrangement" x={own.arrangement} t={t} />}
            </div>
            {own.arrangement && <ApprovalProtocol key={own.arrangement.version} quiet docType={arrangementType} docId={own.arrangement.id} language={language} />}
          </DeskSection>
        </section>
      )}
      {doing?.k === "propose" && <ProposeForm d={d} {...props} />}
      {doing?.k === "arrange" && <CostForm d={d} own={own} {...props} />}
      {doing?.k === "penalty" && (
        <StepForm path={`hse/observations/${d.id}/penalty/decide`} way={doing.way} {...props}>
          <p>
            <b>{d.party}</b> · {rupees(p.proposedPaise)}
          </p>
        </StepForm>
      )}
      {doing?.k === "removal" && (
        <StepForm path={`hse/worker-removals/${doing.x.id}/decide`} way={doing.way} {...props}>
          <p>
            <b>{[doing.x.code, doing.x.name].filter(Boolean).join(" · ")}</b> · {doing.x.rule} × {doing.x.times}
          </p>
        </StepForm>
      )}
      {doing?.k === "arrangement" && (
        <StepForm path={`hse/arrangements/${doing.x.id}/decide`} way={doing.way} {...props}>
          <Arrangement x={doing.x} t={t} />
        </StepForm>
      )}
    </>
  );
}
function Arrangement({ x, t }) {
  return (
    <>
      <p className="penaltyAmount">
        <strong>{rupees(x.amountPaise)}</strong>
        <span>{x.words}</span>
      </p>
      <ul className="penaltyCosts">
        {x.lines.map((l, i) => (
          <li key={i}>
            <span>
              {l.words}
              <small>{[" " + t(costKinds[l.kind]), l.paper, l.quantityMilli && `${amount(l.quantityMilli)} ${t(l.unit)}`].filter(Boolean).join(" · ")}</small>
            </span>
            <b className="penaltyMoney">{rupees(l.amountPaise)}</b>
          </li>
        ))}
      </ul>
      {x.sentBack && (
        <p className="siteWarn">
          {t("Sent back")}: {x.sentBack}
        </p>
      )}
      {x.debitNote && <p className="siteNote">{t("Debit note") + " " + x.debitNote}</p>}
    </>
  );
}
function ProposeForm({ d, ...props }) {
  const { t } = props,
    w = d.penalty.working,
    counts = w.unit !== "DEFAULT",
    [count, set] = useState(String(w.count)),
    full = w.unitPaise * (Number(count) || 0),
    [less, lower] = useState(false);
  return (
    <EntryForm
      {...props}
      title={t("Propose the penalty")}
      press="Send for approval"
      save={(v, send) =>
        send(`hse/observations/${d.id}/penalty`, {
          ...(counts && { count: Number(count) }),
          amountPaise: less ? paise(v.amount) : full,
          ...(v.reason && { reason: v.reason }),
        })
      }
    >
      <p>
        <b>{d.party}</b> · {d.ruleCode} · {timeWord(w.instance, t)}
      </p>
      {counts && (
        <label>
          {t(w.unit === "WORKER" ? "How many people" : w.unit === "DAY" ? "How many days" : "How many items")}
          <input name="count" type="number" min="1" max={w.most ?? 1000} inputMode="numeric" required value={count} onChange={(e) => set(e.target.value)} />
        </label>
      )}
      <p className="penaltyAmount" data-amount={full}>
        <strong>{rupees(full)}</strong>
        <span>{rupees(w.unitPaise) + " · " + t(ruleUnits[w.unit])}</span>
        {w.demoRate && <DemoRate t={t} />}
      </p>
      <label className="qaCheck">
        <input type="checkbox" checked={less} onChange={(e) => lower(e.target.checked)} />
        {t("Ask for less, with a reason")}
      </label>
      {less && (
        <>
          <label>
            {t("Amount")} (₹)
            <input name="amount" type="number" min="0.01" step="0.01" max={typed(full)} inputMode="decimal" required />
          </label>
          <Reason t={t} least={5} />
        </>
      )}
      <p className="siteNote">{t("The Safety Manager checks, the Project Manager approves, from ₹1,00,000.00 the Project Director too.")}</p>
    </EntryForm>
  );
}
function CostForm({ d, own, ...props }) {
  const { t } = props,
    old = own.arrangement,
    [lines, change] = useState(old?.lines ?? []),
    [kind, choose] = useState("LABOUR"),
    [from, pick] = useState(""),
    [words, name] = useState(""),
    [paper, call] = useState(""),
    [value, type] = useState(""),
    taken = new Set(lines.map((l) => l.sourceId)),
    list = (own.sources?.[kind] ?? []).filter((s) => !taken.has(s.id)),
    source = list.find((s) => s.id === from),
    quantity = value.trim() ? milliOf(value) : source?.left,
    ready = kind === "VENDOR" ? words.trim() && paper.trim() && paise(value) > 0 : source && quantity > 0 && quantity <= source.left;
  function add() {
    change([
      ...lines,
      kind === "VENDOR"
        ? { kind, words: words.trim(), paper: paper.trim(), amountPaise: paise(value) }
        : { kind, sourceId: source.id, words: source.words, paper: source.reference, unit: source.unit, quantityMilli: quantity, amountPaise: Math.round((source.amount * quantity) / source.quantity) },
    ]);
    for (const clear of [pick, name, call, type]) clear("");
  }
  return (
    <EntryForm
      {...props}
      wide
      title={t("Done by us at their cost")}
      press="Send for approval"
      save={(v, send) =>
        send(`hse/observations/${d.id}/arrangement`, {
          ...(old && { version: old.version }),
          words: v.done,
          lines: lines.map(({ kind: k, sourceId, quantityMilli, words: w, paper: n, amountPaise }) => (k === "VENDOR" ? { kind: k, words: w, paper: n, amountPaise } : { kind: k, sourceId, quantityMilli })),
        })
      }
    >
      <label>
        {t("What was done")}
        <input name="done" required maxLength={500} defaultValue={old?.words ?? ""} />
      </label>
      {lines.length > 0 && (
        <ul className="penaltyCosts" data-lines={lines.length}>
          {lines.map((l, i) => (
            <li key={(l.sourceId ?? "") + i}>
              <span>
                {l.words}
                <small>{[" " + t(costKinds[l.kind]), l.paper, l.quantityMilli && `${amount(l.quantityMilli)} ${t(l.unit)}`].filter(Boolean).join(" · ")}</small>
              </span>
              <b className="penaltyMoney">{rupees(l.amountPaise)}</b>
              <button type="button" aria-label={t("Remove") + " " + l.words} onClick={() => change(lines.filter((_, n) => n !== i))}>
                {t("Remove")}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="penaltyAmount">
        <strong>{rupees(lines.reduce((n, l) => n + l.amountPaise, 0))}</strong>
      </p>
      <fieldset className="penaltyAdd">
        <legend>{t("Add a cost")}</legend>
        <label>
          {t("Cost from")}
          <select
            value={kind}
            onChange={(e) => {
              choose(e.target.value);
              pick("");
              type("");
            }}
          >
            {Object.entries(costKinds).map(([k, word]) => (
              <option key={k} value={k}>
                {t(word)}
              </option>
            ))}
          </select>
        </label>
        {kind === "VENDOR" ? (
          <>
            <label>
              {t("What it was")}
              <input value={words} maxLength={200} onChange={(e) => name(e.target.value)} />
            </label>
            <div className="sitePair">
              <label>
                {t("Bill or order of the vendor")}
                <input value={paper} maxLength={120} onChange={(e) => call(e.target.value)} />
              </label>
              <label>
                {t("Amount")} (₹)
                <input type="number" step="0.01" min="0.01" inputMode="decimal" value={value} onChange={(e) => type(e.target.value)} />
              </label>
            </div>
          </>
        ) : (
          <div className="sitePair">
            <label>
              {t("Which record")}
              <select value={from} onChange={(e) => pick(e.target.value)}>
                <option value="">{t(list.length ? "Choose" : "No record of these days")}</option>
                {list.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.reference} · {shortDay(s.day)} · {s.words} · {amount(s.left)} {t(s.unit)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Quantity")}
              <input type="number" step="0.001" min="0.001" inputMode="decimal" placeholder={source ? amount(source.left) : ""} value={value} onChange={(e) => type(e.target.value)} />
            </label>
          </div>
        )}
        <button type="button" disabled={!ready} onClick={add}>
          {t("Add")}
        </button>
      </fieldset>
      <p className="siteNote">{t("Each record of labour or stores is taken once. The Project Manager approves it, then the debit note is made.")}</p>
    </EntryForm>
  );
}
