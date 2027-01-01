import { Banknote, Building2, ChevronRight, FileText, HandCoins, Inbox } from "lucide-react";
import { useState } from "react";
import {
  cashByHand,
  cashKinds,
  cashStates,
  cashTones,
  paymentsPath,
  receiptKinds,
} from "../../../shared/payments";
import { cash } from "../../../shared/rupees";
import { say } from "../../../shared/words/say";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { useSend } from "../proc/parts";
import { Badge } from "./Payables";
import { Figures, FormSheet, Reason, Wait, paise } from "./Payments";
import { fullDate } from "./words";
// Cash: every payment and receipt is checked at its entry against what the same
// person had in cash that day. Above the limit it is blocked, a split is named,
// and the CFO decides an exception that the rules allow.
const filters = [
  ["", "All"],
  ["blocked", "Blocked"],
  ["exceptions", "Exceptions"],
  ["report", "Over the limit"],
];
const kindWord = (r) => (r.direction === "IN" ? receiptKinds : cashKinds)[r.kind];
const Word = ({ r, t }) => (
  <span className="payWords">
    <Badge tone={cashTones[r.state]}>{t(cashStates[r.state])}</Badge>
    {r.split && <Badge tone="bad">{t("Split")}</Badge>}
  </span>
);
export function CashPayments({ go, route, scope, lang, t, frame }) {
  const wide = !usePhone(899),
    [version, refresh] = useState(0),
    [adding, add] = useState(false),
    [filter, choose] = useState(""),
    [asking, ask] = useState(null),
    { busy, send, error: wrong } = useSend("fin/payments/cash/", t),
    query = { projectId: scope || "all", filter },
    { data, error } = useServerData(true, "fin/payments/cash", "", query, String(version), true),
    one = useServerData(!!route.id, "fin/payments/cash/" + route.id, "", {}, String(version), true),
    open = (id) => go(paymentsPath, "All", id, scope, { q: "cash" }),
    changed = () => {
      ask(null);
      add(false);
      refresh((n) => n + 1);
    };
  if (!data) return frame(null, <Wait {...{ error, t }} />);
  const exception = asking && (
    <FormSheet
      heading="Ask for an exception"
      help="The rules allow cash above the limit in a few cases. The CFO decides, and the tax audit sees it."
      label="Send to the CFO"
      {...{ t, busy, error: wrong }}
      close={() => ask(null)}
      run={(f) => send(asking.id + "/exception", "POST", { caseCode: f.case, reason: f.reason }, changed)}
    >
      <label>
        {t("Case")}
        <select name="case" required>
          {data.cases.map((c) => (
            <option key={c.code} value={c.code}>
              {t(c.name)}
            </option>
          ))}
        </select>
      </label>
      <Reason t={t} />
    </FormSheet>
  );
  if (route.id) {
    const r = one.data;
    if (!r) return frame(null, <Wait {...{ error: one.error, t }} />);
    const stopped = ["BLOCKED", "ASKED", "BANK"].includes(r.state);
    return frame(
      null,
      <>
        <section className="accCard payTitle" data-cash={r.number}>
          <span>
            <small>{[r.project, r.imprestNo, fullDate(r.day)].filter(Boolean).join(" · ")}</small>
            <b className="payBig">
              {t(stopped ? (r.direction === "IN" ? "Cash receipt blocked" : "Cash payment blocked") : kindWord(r))}
            </b>
            <small>{r.number}</small>
          </span>
          <Word {...{ r, t }} />
        </section>
        {r.words && (
          <p className="accCard postTold prunStop" role="status">
            {t(r.words)}
          </p>
        )}
        <div className="paySplit">
          <section className="accCard">
            <DeskSection title={t("Payment")} icon={Banknote}>
              <dl className="payFacts">
                {[
                  [r.direction === "IN" ? "Received from" : "Payee", r.payee],
                  ["Amount", cash(r.amountPaise)],
                  ["To the same person that day", r.dayPaise !== r.amountPaise && cash(r.dayPaise)],
                  ["Limit for one person in a day", r.limitPaise && cash(r.limitPaise)],
                  ["For", r.purpose],
                  ["Kind", t(kindWord(r))],
                  ["PAN", r.pan],
                  ["Event", r.eventRef],
                  ["Paper", r.sourceNo],
                  ["Case", r.case && t(r.case)],
                  ["Reason", r.reason],
                  ["Entered by", r.by],
                ]
                  .filter(([, v]) => v)
                  .map(([label, v]) => (
                    <div key={label}>
                      <dt>{t(label)}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
              </dl>
              <p className="accNote prunNote">
                {t("The limit comes from the dated tax master.")} {t("Confirm with the tax adviser.")}
              </p>
            </DeskSection>
          </section>
          <div className="payStack">
            {(r.can.bank || r.can.ask || r.can.cancel || r.state === "BANK") && (
              <section className="accCard">
                <DeskSection title={t("What to do")} icon={Building2}>
                  <p className="accNote prunNote">
                    {t(
                      r.state === "BANK"
                        ? "Accounts was told. It enters a bill without an order, and a payment run pays it into the checked account."
                        : r.can.cancel
                          ? "A wrong entry can be cancelled by its maker."
                          : "The head office can pay it by bank transfer instead. Cash above the limit needs the CFO.",
                    )}
                  </p>
                  {wrong}
                  <div className="payActions prunDo">
                    {r.can.bank && (
                      <button
                        type="button"
                        className="primary"
                        disabled={busy}
                        onClick={() => send(r.id + "/bank", "POST", {}, changed)}
                      >
                        {t("Pay from head office")}
                      </button>
                    )}
                    {r.can.ask && (
                      <button type="button" onClick={() => ask(r)}>
                        {t("Ask for an exception")}
                      </button>
                    )}
                    {r.can.cancel && (
                      <button type="button" disabled={busy} onClick={() => send(r.id + "/cancel", "POST", {}, changed)}>
                        {t("Cancel the entry")}
                      </button>
                    )}
                  </div>
                </DeskSection>
              </section>
            )}
            {["ASKED", "EXCEPTION"].includes(r.state) && (
              <section className="accCard">
                <DeskSection title={t("Approval")} icon={FileText}>
                  <ApprovalProtocol docType={r.docType} docId={r.id} language={lang} onChange={changed} />
                </DeskSection>
              </section>
            )}
          </div>
        </div>
        {exception}
      </>,
    );
  }
  return frame(
    data.canCreate.length > 0 && (
      <button type="button" className="primary" onClick={() => add(true)}>
        {t("Enter cash")}
      </button>
    ),
    <>
      <Figures
        t={t}
        rows={[
          ["Limit for one person in a day", data.limits.paymentPaise === null ? "—" : cash(data.limits.paymentPaise)],
          ["Blocked", data.totals.blocked, data.totals.blocked ? "bad" : undefined],
          ["Splits", data.totals.splits, data.totals.splits ? "bad" : undefined],
          ["Exceptions", data.totals.exceptions, data.totals.exceptions ? "wait" : undefined],
        ]}
      />
      <section className="accCard payList">
        <div className="payBar">
          <DeskTabs label={t("Status")}>
            {filters.map(([k, label]) => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => choose(k)}>
                {t(label)}
              </button>
            ))}
          </DeskTabs>
          <a
            className="prunFile"
            href={"/api/v1/fin/payments/cash-payments-over-limit?" + new URLSearchParams({ projectId: scope || "all" })}
            download
          >
            {t("Report for the tax audit")}
          </a>
        </div>
        {!data.rows.length ? (
          <p className="accNote payEmpty">
            <Inbox size={18} aria-hidden="true" /> {t("No cash entries here")}
          </p>
        ) : wide ? (
          <div className="accTable payTable">
            <table>
              <thead>
                <tr>
                  <th>{t("Entry")}</th>
                  <th>{t("Person")}</th>
                  <th>{t("For")}</th>
                  <th className="num">{t("Amount")}</th>
                  <th className="num">{t("Same day")}</th>
                  <th>{t("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} data-cash={r.number}>
                    <th scope="row">
                      <button type="button" className="accLink" onClick={() => open(r.id)}>
                        {r.number}
                      </button>
                      <small>
                        {fullDate(r.day)} · {r.project}
                      </small>
                    </th>
                    <td>{r.payee}</td>
                    <td>
                      {r.purpose}
                      <small>{t(kindWord(r))}</small>
                    </td>
                    <td className="num postMoney">{cash(r.amountPaise)}</td>
                    <td className="num postMoney">{cash(r.dayPaise)}</td>
                    <td>
                      <Word {...{ r, t }} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="accRows payRows">
            {data.rows.map((r) => (
              <li key={r.id} data-cash={r.number}>
                <button type="button" className="workRow accPick" onClick={() => open(r.id)}>
                  <span>
                    <b>{r.payee}</b>
                    <small>
                      {fullDate(r.day)} · {t(kindWord(r))}
                    </small>
                    <span className="payLine">
                      <b className="postMoney">{cash(r.amountPaise)}</b>
                      <Word {...{ r, t }} />
                    </span>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {adding && (
        <Enter
          {...{ data, scope, lang, t }}
          close={() => add(false)}
          done={(r) => (r.state === "BLOCKED" ? open(r.id) : changed())}
        />
      )}
    </>,
  );
}
function Enter({ data, scope, lang, t, close, done }) {
  const { busy, send, error } = useSend("fin/payments/", t),
    [direction, turn] = useState("OUT"),
    kinds = direction === "IN" ? Object.keys(receiptKinds) : cashByHand,
    projects = data.projects.filter((p) => data.canCreate.includes(p.code)),
    limit = direction === "IN" ? data.limits.receiptPaise : data.limits.paymentPaise;
  return (
    <FormSheet
      heading="Enter cash"
      label="Check and save"
      {...{ close, t, busy, error }}
      run={(f) =>
        send(
          "cash",
          "POST",
          {
            direction,
            projectId: f.project,
            kind: f.kind,
            day: f.day,
            payee: f.payee,
            pan: f.pan || undefined,
            phone: f.phone || undefined,
            purpose: f.purpose,
            eventRef: f.eventRef || undefined,
            imprestNo: f.imprestNo || undefined,
            amountPaise: paise(f.amount),
          },
          done,
        )
      }
    >
      <DeskTabs label={t("Cash")}>
        {[
          ["OUT", "Payment"],
          ["IN", "Receipt"],
        ].map(([k, label]) => (
          <button key={k} type="button" aria-pressed={direction === k} onClick={() => turn(k)}>
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      <p className="accNote">
        <HandCoins size={16} aria-hidden="true" />{" "}
        {limit === null
          ? t("The limit is not in the master")
          : say(lang, direction === "IN" ? "Refused from {amount}" : "Blocked above {amount} to one person in a day", { amount: cash(limit) })}
      </p>
      <label>
        {t("Project")}
        <select name="project" defaultValue={scope && scope !== "all" ? scope : projects[0]?.code}>
          {projects.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Kind")}
        <select name="kind" key={direction}>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {t((direction === "IN" ? receiptKinds : cashKinds)[k])}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Date")}
        <input type="date" name="day" required max={data.day} defaultValue={data.day} />
      </label>
      <label>
        {t(direction === "IN" ? "Received from" : "Payee")}
        <input name="payee" required maxLength={120} />
      </label>
      <label>
        {t("PAN, if known")}
        <input name="pan" maxLength={10} autoCapitalize="characters" />
      </label>
      <label>
        {t("Phone, if known")}
        <input name="phone" type="tel" maxLength={16} />
      </label>
      <label>
        {t("Amount (₹)")}
        <input type="number" name="amount" inputMode="decimal" required min="0.01" step="0.01" />
      </label>
      <label>
        {t("What it is for")}
        <input name="purpose" required minLength={3} maxLength={200} />
      </label>
      {direction === "IN" ? (
        <label>
          {t("Event, such as the number of the auction")}
          <input name="eventRef" maxLength={80} />
        </label>
      ) : (
        <label>
          {t("Imprest number")}
          <input name="imprestNo" maxLength={40} />
        </label>
      )}
    </FormSheet>
  );
}
