import { Landmark, Percent, ReceiptText, Scale } from "lucide-react";
import { useState } from "react";
import {
  challanStates,
  challanTones,
  gstPath,
  gstTabs,
} from "../../../../shared/gstLedgers";
import { expenseHeads } from "../../../../shared/payables";
import { say } from "../../../../shared/words/say";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { useSend } from "../../proc/parts";
import { months, monthWord } from "../centres/parts";
import { FormSheet, Wait } from "../Payments";
import { fullDate } from "../words";
import { Credits } from "./Credits";
import { Ledgers, ReverseCharge } from "./Ledgers";
import { Rules } from "./Rules";
import { dueWords, gstText, HeadTable, money, State, Tiles } from "./parts";
// GST of a registration in a month: what is owed, the credit that pays it, the
// tax under reverse charge, and our mirror of the two ledgers of the portal.
// Nothing here is sent to the government.
const priorMonth = () => months()[1];
export default function Gst(props) {
  const { actor, go, route, scope, hasPath } = props,
    lang = actor.language,
    t = gstText(lang),
    tab = gstTabs.some(([q]) => q === route.q) ? route.q : "",
    // An approval opens the page with "GSTIN.month".
    [, asked = "", month0 = ""] =
      /^(\w{15})\.(\d{4}-\d{2})$/.exec(route.id ?? "") ?? [],
    [gstin, chooseGstin] = useState(asked),
    [month, chooseMonth] = useState(month0 || priorMonth),
    tools = { actor, go, scope, hasPath, lang, t, gstin, month },
    frame = (data, children, primary = null) => (
      <div className="accPage payPage gstPage">
        <PageHeader
          title={t("GST ledgers")}
          parent={t("Accounts")}
          t={t}
          glyph={<Percent />}
          back={() => go(hasPath("/home") ? "/home" : "/", "All", "", scope)}
          primary={primary || null}
        />
        <DeskTabs label={t("GST ledgers")}>
          {gstTabs.map(([q, label]) => (
            <button
              key={q}
              type="button"
              aria-pressed={tab === q}
              onClick={() => go(gstPath, "All", "", scope, q ? { q } : {})}
            >
              {t(label)}
            </button>
          ))}
        </DeskTabs>
        {data?.registrations && (
          <div className="gstBar">
            <select
              aria-label={t("GST registration")}
              value={data.gstin}
              onChange={(e) => chooseGstin(e.target.value)}
            >
              {data.registrations.map((r) => (
                <option key={r.gstin} value={r.gstin}>
                  {r.stateName + " " + r.gstin}
                </option>
              ))}
            </select>
            <select
              aria-label={t("Month")}
              value={month}
              onChange={(e) => chooseMonth(e.target.value)}
            >
              {[...new Set([month, ...months()])]
                .sort()
                .reverse()
                .map((m) => (
                  <option key={m} value={m}>
                    {monthWord(m, lang)}
                  </option>
                ))}
            </select>
            <small className="gstAdvice">{t("Confirm with tax adviser")}</small>
          </div>
        )}
        {children}
      </div>
    ),
    Body = {
      "": Working,
      itc: Credits,
      rcm: ReverseCharge,
      ledgers: Ledgers,
      rules: Rules,
    }[tab];
  return <Body key={tab} {...{ tools, frame }} />;
}
const rowLabels = {
  output: "Output GST",
  late: "From earlier months",
  short: "Credit given back above the balance",
  creditUsed: "Less: credit used",
  tax: "Tax to pay in cash",
  reverse: "Reverse charge, in cash",
  fromLedger: "Less: paid from the cash ledger",
  pay: "Cash to pay",
};
function Working({ tools, frame }) {
  const { lang, t, gstin, month } = tools,
    phone = usePhone(699),
    [version, refresh] = useState(0),
    [sheet, open] = useState(null),
    { data: d, error } = useServerData(
      true,
      "fin/gst/working",
      "",
      { month, ...(gstin && { gstin }) },
      String(version),
      true,
    );
  if (!d) return frame(null, <Wait {...{ error, t }} />);
  const x = d.tiles,
    due = dueWords(d.due, d.day, lang),
    sum = (key) =>
      d.all.some((r) => r[key] == null)
        ? null
        : d.all.reduce((n, r) => n + r[key], 0),
    done = () => {
      open(null);
      refresh((n) => n + 1);
    },
    rows = d.rows.filter(
      (r) => !["late", "short", "fromLedger"].includes(r.key) || r.total,
    );
  return frame(
    d,
    <>
      <Tiles
        t={t}
        rows={[
          ["Output", money(x.outputPaise)],
          ["ITC eligible", money(x.eligiblePaise), "good"],
          [
            "Held",
            money(x.heldPaise),
            x.heldPaise ? "wait" : "",
            x.heldCount > 2
              ? say(lang, "{n} invoices", {
                  n: x.heldCount,
                  count: x.heldCount,
                })
              : x.heldPapers.join(", "),
          ],
          [
            "Blocked",
            money(x.blockedPaise),
            x.blockedPaise ? "bad" : "",
            x.blockedHeads.map((h) => t(expenseHeads[h].label)).join(", "),
          ],
          ["RCM", money(x.reversePaise)],
          [
            "Cash to pay",
            money(d.confirmed ? d.payment.leftPaise : x.cashPaise),
            !d.payment.leftPaise ? "good" : d.due.lateDays ? "bad" : "wait",
            d.confirmed && d.payment.leftPaise === 0
              ? t("Paid")
              : d.due.on && fullDate(d.due.on) + " · " + due,
          ],
        ]}
      />
      {d.missing.length > 0 && (
        <p className="accNote gstWarn" role="status">
          {t("A dated rule of GST is missing. The Rules tab shows it.")}
        </p>
      )}
      {d.openBefore.length > 0 && (
        <p className="accNote">
          {say(lang, "Not confirmed yet: {months}", {
            months: d.openBefore.map((m) => monthWord(m, lang)).join(", "),
          })}
        </p>
      )}
      {d.unplacedPaise > 0 && (
        <p className="accNote gstWarn" role="status">
          {say(
            lang,
            "GST of {amount} is in the books without a GST registration",
            {
              amount: money(d.unplacedPaise),
            },
          )}
        </p>
      )}
      {!phone && (
        <>
          <section className="accCard">
            <DeskSection title={t("Working of the month")} icon={Scale}>
              <HeadTable
                {...{ rows, t }}
                labels={rowLabels}
                strong={["tax", "pay"]}
                caption={t("Working of the month")}
              />
              {d.payment.interestPaise > 0 && (
                <p className="accNote">
                  {t("Interest on late payment") +
                    ": " +
                    money(d.payment.interestPaise)}
                </p>
              )}
              <p className="accNote">
                {d.confirmed
                  ? say(
                      lang,
                      "Confirmed by {name} on {date}. What is entered later goes to the next month.",
                      {
                        name: d.confirmed.by,
                        date: fullDate(d.confirmed.on),
                      },
                    )
                  : t("Not confirmed. The figures follow the books.")}
              </p>
            </DeskSection>
          </section>
          {d.rates.length > 0 && <Rates {...{ d, lang, t }} />}
          <Challans
            {...{ d, lang, t }}
            pay={(c) => open({ kind: "paid", c })}
            cancel={(c) => open({ kind: "cancel", c })}
          />
        </>
      )}
      <section className="accCard">
        <DeskSection title={t("All GST registrations")} icon={Landmark}>
          <ul className="accLevels gstAll">
            {d.all.map((r) => (
              <li key={r.gstin} data-gstin={r.gstin}>
                <span>
                  <b>{r.stateName}</b>
                  <small>{r.gstin}</small>
                  <small>
                    {[
                      t("Output") +
                        " " +
                        money(r.outputPaise) +
                        (r.outputPapers.length
                          ? " (" + r.outputPapers.join(", ") + ")"
                          : ""),
                      t("ITC") + " " + money(r.eligiblePaise),
                    ].join(" · ")}
                  </small>
                </span>
                <b className="postMoney">{money(r.cashPaise)}</b>
              </li>
            ))}
            <li data-gstin="all" className="gstSum">
              <b>
                {d.due.on
                  ? say(lang, "Total due {date}", { date: fullDate(d.due.on) })
                  : t("Total")}
              </b>
              <b className="postMoney">{money(sum("cashPaise"))}</b>
            </li>
          </ul>
        </DeskSection>
      </section>
      {sheet?.kind === "confirm" && (
        <Confirm {...{ d, lang, t, done }} close={() => open(null)} />
      )}
      {sheet?.kind === "challan" && (
        <Prepare {...{ d, lang, t, done }} close={() => open(null)} />
      )}
      {sheet?.kind === "paid" && (
        <Paid {...{ d, lang, t, done }} c={sheet.c} close={() => open(null)} />
      )}
      {sheet?.kind === "cancel" && (
        <Cancel {...{ lang, t, done }} c={sheet.c} close={() => open(null)} />
      )}
    </>,
    !phone && d.can.confirm ? (
      <button
        type="button"
        className="primary"
        onClick={() => open({ kind: "confirm" })}
      >
        {t("Confirm the month")}
      </button>
    ) : !phone && d.can.challan ? (
      <button
        type="button"
        className="primary"
        onClick={() => open({ kind: "challan" })}
      >
        {t("Challan")}
      </button>
    ) : null,
  );
}
const rateWord = (bp, lang, t) =>
  bp == null
    ? t("Rate not given by the paper")
    : say(lang, "{n} %", {
        n: (bp / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 }),
      });
function Rates({ d, lang, t }) {
  const wide = !usePhone(899),
    papers = (r) =>
      r.papers.join(", ") +
      (r.count > r.papers.length ? " +" + (r.count - r.papers.length) : "");
  return (
    <section className="accCard">
      <DeskSection
        title={t("Output by rate")}
        icon={Percent}
        count={d.rates.length}
      >
        {wide ? (
          <div className="accTable gstTable">
            <table>
              <thead>
                <tr>
                  <th>{t("Rate")}</th>
                  <th>{t("Papers")}</th>
                  <th className="num">{t("Taxable value")}</th>
                  <th className="num">{t("GST")}</th>
                </tr>
              </thead>
              <tbody>
                {d.rates.map((r) => (
                  <tr key={String(r.rateBp)}>
                    <th scope="row">{rateWord(r.rateBp, lang, t)}</th>
                    <td>{papers(r)}</td>
                    <td className="num postMoney">{money(r.taxablePaise)}</td>
                    <td className="num postMoney">{money(r.totalPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <dl className="gstLines">
            {d.rates.map((r) => (
              <div key={String(r.rateBp)}>
                <dt>
                  {rateWord(r.rateBp, lang, t)}
                  <small>{papers(r)}</small>
                </dt>
                <dd className="postMoney">{money(r.totalPaise)}</dd>
              </div>
            ))}
          </dl>
        )}
      </DeskSection>
    </section>
  );
}
function Challans({ d, lang, t, pay, cancel }) {
  return (
    <section className="accCard">
      <DeskSection
        title={t("Challans")}
        icon={ReceiptText}
        count={d.challans.length}
      >
        {d.challans.length ? (
          <ul className="accLevels gstChallans">
            {d.challans.map((c) => (
              <li key={c.id} data-challan={c.number}>
                <span>
                  <b>{c.number}</b>
                  <small>
                    {[
                      c.cpin && "CPIN " + c.cpin,
                      c.cin && "CIN " + c.cin,
                      c.paidOn
                        ? say(lang, "Paid on {date}", {
                            date: fullDate(c.paidOn),
                          })
                        : say(lang, "To pay on {date}", {
                            date: fullDate(c.payOn),
                          }),
                      c.interestPaise > 0 &&
                        t("Interest") + " " + money(c.interestPaise),
                      c.maker,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  {c.state === "PREPARED" && (
                    <span className="prunActs">
                      {d.can.pay && !c.mine && (
                        <button
                          type="button"
                          className="prunSmall"
                          onClick={() => pay(c)}
                        >
                          {t("Record the payment")}
                        </button>
                      )}
                      {c.mine && (
                        <button
                          type="button"
                          className="prunSmall"
                          onClick={() => cancel(c)}
                        >
                          {t("Cancel the challan")}
                        </button>
                      )}
                    </span>
                  )}
                </span>
                <span className="payEnd">
                  <b className="postMoney">{money(c.totalPaise)}</b>
                  <State tone={challanTones[c.state]}>
                    {t(challanStates[c.state])}
                  </State>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="accNote">
            {t(
              d.confirmed
                ? "No challan yet"
                : "A challan is made after the month is confirmed",
            )}
          </p>
        )}
      </DeskSection>
    </section>
  );
}
function Confirm({ d, lang, t, close, done }) {
  const { busy, send, error } = useSend("fin/gst/", t);
  return (
    <FormSheet
      heading="Confirm the month"
      help="The figures stay as they are now and the credit pays the output in the books. Nothing is sent to the GST portal."
      label="Confirm"
      {...{ close, t, busy, error }}
      run={() =>
        send(
          "confirm",
          "POST",
          { gstin: d.gstin, month: d.month, cashPaise: d.tiles.cashPaise },
          done,
        )
      }
    >
      <dl className="gstLines">
        {[
          [t("GST registration"), d.stateName + " " + d.gstin],
          [t("Month"), monthWord(d.month, lang)],
          [t("Cash to pay"), money(d.tiles.cashPaise)],
          [t("Held"), money(d.tiles.heldPaise)],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </FormSheet>
  );
}
const Cpin = ({ t, must = false }) => (
  <label>
    {t("CPIN of the portal (14 digits)")}
    <input
      name="cpin"
      inputMode="numeric"
      pattern="\d{14}"
      maxLength={14}
      required={must}
    />
  </label>
);
function Prepare({ d, lang, t, close, done }) {
  const { busy, send, error } = useSend("fin/gst/", t);
  return (
    <FormSheet
      heading="Challan"
      help="Make the challan PMT-06 on the GST portal and keep its number here. This page sends nothing and pays nothing."
      label="Save the challan"
      {...{ close, t, busy, error }}
      run={(f) =>
        send(
          "challans",
          "POST",
          { gstin: d.gstin, month: d.month, payOn: f.payOn, cpin: f.cpin },
          done,
        )
      }
    >
      <p className="accNote">
        {say(lang, "Left to pay today: {amount}", {
          amount: money(d.payment.leftPaise),
        })}
      </p>
      <label>
        {t("Day of payment")}
        <input
          type="date"
          name="payOn"
          required
          min={d.day}
          defaultValue={d.day}
        />
      </label>
      <Cpin t={t} />
    </FormSheet>
  );
}
function Paid({ d, c, t, close, done }) {
  const { busy, send, error } = useSend("fin/gst/challans/", t);
  return (
    <FormSheet
      heading={c.number}
      help="Enter what the bank gave after the payment. The entry goes into the books."
      label="Record the payment"
      {...{ close, t, busy, error }}
      run={(f) =>
        send(
          c.id + "/paid",
          "POST",
          {
            version: c.version,
            cin: f.cin,
            cpin: f.cpin,
            paidOn: f.paidOn,
            bankAccountId: f.bank,
          },
          done,
        )
      }
    >
      <p className="accNote">{money(c.totalPaise)}</p>
      {!c.cpin && <Cpin t={t} must />}
      <label>
        {t("CIN of the bank")}
        <input
          name="cin"
          required
          minLength={17}
          maxLength={18}
          autoCapitalize="characters"
        />
      </label>
      <label>
        {t("Paid on")}
        <input
          type="date"
          name="paidOn"
          required
          max={d.day}
          defaultValue={d.day}
        />
      </label>
      <label>
        {t("Our bank account")}
        <select name="bank" required>
          {d.banks.map((b) => (
            <option key={b.id} value={b.id}>
              {b.code}
            </option>
          ))}
        </select>
      </label>
    </FormSheet>
  );
}
function Cancel({ c, t, close, done }) {
  const { busy, send, error } = useSend("fin/gst/challans/", t);
  return (
    <FormSheet
      heading={c.number}
      help="The challan is cancelled and a new one can be made."
      label="Cancel the challan"
      {...{ close, t, busy, error }}
      run={() => send(c.id + "/cancel", "POST", { version: c.version }, done)}
    >
      <p className="accNote">{money(c.totalPaise)}</p>
    </FormSheet>
  );
}
