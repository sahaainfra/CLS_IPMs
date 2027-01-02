import { BookOpen, Landmark, ReceiptText, Truck } from "lucide-react";
import { useState } from "react";
import { heads, taxHeads } from "../../../../shared/gstLedgers";
import { say } from "../../../../shared/words/say";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { usePhone } from "../../../platform/workdesk/PageHeader";
import { useSend } from "../../proc/parts";
import { monthWord } from "../centres/parts";
import { FormSheet, paise, Wait } from "../Payments";
import { fullDate } from "../words";
import { HeadTable, money, State, Tiles } from "./parts";
// The tax that we pay for our suppliers, and our mirror of the credit ledger and
// the cash ledger of the portal.
export function ReverseCharge({ tools, frame }) {
  const { lang, t, gstin, month } = tools,
    wide = !usePhone(899),
    { data: d, error } = useServerData(
      true,
      "fin/gst/reverse",
      "",
      { month, ...(gstin && { gstin }) },
      "",
      true,
    );
  if (!d) return frame(null, <Wait {...{ error, t }} />);
  return frame(
    d,
    <>
      <Tiles
        t={t}
        rows={[
          ["Tax paid in cash", money(d.totals.taxPaise)],
          ["Input claimed in the month", money(d.totals.inputPaise), "good"],
          ["Bills", d.rows.length],
        ]}
      />
      <section className="accCard">
        <DeskSection
          title={t("Reverse charge")}
          icon={Truck}
          count={d.rows.length}
        >
          {!d.rows.length ? (
            <p className="accNote">
              {t("No bill under reverse charge in this month")}
            </p>
          ) : wide ? (
            <div className="accTable gstTable">
              <table>
                <thead>
                  <tr>
                    <th>{t("Invoice")}</th>
                    <th>{t("Supplier")}</th>
                    <th>{t("Our own invoice")}</th>
                    <th className="num">{t("Taxable value")}</th>
                    <th className="num">{t("RCM")}</th>
                    <th className="num">{t("ITC")}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.rows.map((r) => (
                    <tr key={r.id} data-invoice={r.invoiceNo}>
                      <th scope="row">
                        {r.invoiceNo}
                        <small>{r.no + " · " + fullDate(r.day)}</small>
                      </th>
                      <td>
                        {r.partner}
                        <small>
                          {[r.head && t(r.head), !r.registered && t("No GSTIN")]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </td>
                      <td>{r.selfInvoice ?? "—"}</td>
                      <td className="num postMoney">{money(r.taxablePaise)}</td>
                      <td className="num postMoney">{money(r.totalPaise)}</td>
                      <td className="num postMoney">{money(r.inputPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ul className="accLevels gstCredits">
              {d.rows.map((r) => (
                <li key={r.id} data-invoice={r.invoiceNo}>
                  <span>
                    <b>{r.invoiceNo}</b>
                    <small>
                      {[
                        r.partner,
                        r.head && t(r.head),
                        r.selfInvoice &&
                          t("Our own invoice") + " " + r.selfInvoice,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                  <b className="postMoney">{money(r.totalPaise)}</b>
                </li>
              ))}
            </ul>
          )}
          <p className="accNote">
            {d.heads?.length
              ? say(lang, "Heads under reverse charge: {heads}", {
                  heads: d.heads.map(t).join(", "),
                })
              : t("No expense head is set for reverse charge")}
          </p>
        </DeskSection>
      </section>
      {d.charged.length > 0 && (
        <section className="accCard">
          <DeskSection
            title={t("The supplier charged the GST")}
            icon={ReceiptText}
            count={d.charged.length}
          >
            <p className="accNote">
              {t(
                "These bills stand under a head of reverse charge, but the supplier charged the GST. Check them with the tax adviser.",
              )}
            </p>
            <ul className="accLevels gstCredits">
              {d.charged.map((r) => (
                <li key={r.no}>
                  <span>
                    <b>{r.invoiceNo}</b>
                    <small>{[r.partner, t(r.head), r.no].join(" · ")}</small>
                  </span>
                  <b className="postMoney">{money(r.taxPaise)}</b>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      )}
    </>,
  );
}
const creditLabels = {
    opening: "Opening balance",
    claimed: "Credit of the month",
    reverseInput: "Input of reverse charge",
    reclaimed: "Claimed again after payment",
    reversed: "Given back, not paid in time",
    common: "Given back for exempt supplies",
    short: "Given back above the balance, paid as tax",
    used: "Used for the output",
    closing: "Closing balance",
  },
  cashLabels = {
    opening: "Opening balance",
    tds: "GST cut by clients",
    deposited: "Paid by challan",
    used: "Used",
    closing: "Closing balance",
  };
export function Ledgers({ tools, frame }) {
  const { lang, t, gstin, month } = tools,
    wide = !usePhone(899),
    [version, refresh] = useState(0),
    [client, accept] = useState(null),
    { data: d, error } = useServerData(
      true,
      "fin/gst/ledgers",
      "",
      { month, ...(gstin && { gstin }) },
      String(version),
      true,
    );
  if (!d) return frame(null, <Wait {...{ error, t }} />);
  const keep = (r) =>
    ["opening", "claimed", "used", "deposited", "closing"].includes(r.key) ||
    r.total;
  return frame(
    d,
    <>
      <p className="accNote">
        {t(
          "Our books' mirror of the portal. Compare it with the ledgers on the GST portal.",
        )}{" "}
        <State tone={d.books.equal ? "good" : "bad"}>
          {d.books.equal
            ? t("Equal to the books")
            : say(lang, "The books differ by {amount}", {
                amount: money(
                  Math.abs(d.books.booksPaise - d.books.creditPaise),
                ),
              })}
        </State>
      </p>
      <section className="accCard">
        <DeskSection title={t("Electronic credit ledger")} icon={BookOpen}>
          <HeadTable
            rows={d.credit.filter(keep)}
            labels={creditLabels}
            strong={["closing"]}
            caption={t("Electronic credit ledger")}
            t={t}
          />
        </DeskSection>
      </section>
      <section className="accCard">
        <DeskSection title={t("Electronic cash ledger")} icon={Landmark}>
          <HeadTable
            rows={d.cash.filter(keep)}
            labels={cashLabels}
            strong={["closing"]}
            caption={t("Electronic cash ledger")}
            t={t}
          />
        </DeskSection>
      </section>
      <section className="accCard">
        <DeskSection
          title={t("GST cut by clients (GSTR-7)")}
          icon={ReceiptText}
          count={d.clientTds.length}
        >
          {d.clientTds.length ? (
            <ul className="accLevels gstCredits">
              {d.clientTds.map((c) => (
                <li key={c.partnerCode} data-client={c.partnerCode}>
                  <span>
                    <b>{c.partnerName}</b>
                    <small>
                      {say(lang, "Cut {cut}, in the cash ledger {taken}", {
                        cut: money(c.cutPaise),
                        taken: money(c.acceptedPaise),
                      })}
                    </small>
                    {d.can.accept && !d.confirmed && c.waitingPaise > 0 && (
                      <span className="prunActs">
                        <button
                          type="button"
                          className="prunSmall"
                          onClick={() => accept(c)}
                        >
                          {t("It reached the cash ledger")}
                        </button>
                      </span>
                    )}
                  </span>
                  <span className="payEnd">
                    <b className="postMoney">{money(c.waitingPaise)}</b>
                    <State tone={c.waitingPaise ? "wait" : "good"}>
                      {t(c.waitingPaise ? "Waiting" : "Done")}
                    </State>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="accNote">{t("No client cut GST")}</p>
          )}
        </DeskSection>
      </section>
      <section className="accCard">
        <DeskSection
          title={t("Months")}
          icon={BookOpen}
          count={d.months.length}
        >
          {wide ? (
            <div className="accTable gstTable">
              <table>
                <thead>
                  <tr>
                    <th>{t("Month")}</th>
                    <th className="num">{t("Output")}</th>
                    <th className="num">{t("Credit used")}</th>
                    <th className="num">{t("Credit left")}</th>
                    <th className="num">{t("Cash to pay")}</th>
                    <th>{t("Status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.months.map((m) => (
                    <tr key={m.month} data-month={m.month}>
                      <th scope="row">{monthWord(m.month, lang)}</th>
                      <td className="num postMoney">{money(m.outputPaise)}</td>
                      <td className="num postMoney">{money(m.usedPaise)}</td>
                      <td className="num postMoney">{money(m.creditPaise)}</td>
                      <td className="num postMoney">{money(m.cashPaise)}</td>
                      <td>
                        <State tone={m.confirmed ? "good" : "wait"}>
                          {t(m.confirmed ? "Confirmed" : "Open")}
                        </State>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ul className="accLevels gstCredits">
              {d.months.map((m) => (
                <li key={m.month} data-month={m.month}>
                  <span>
                    <b>{monthWord(m.month, lang)}</b>
                    <small>{t("Output") + " " + money(m.outputPaise)}</small>
                    <small>
                      {t("Credit left") + " " + money(m.creditPaise)}
                    </small>
                  </span>
                  <span className="payEnd">
                    <b className="postMoney">{money(m.cashPaise)}</b>
                    <State tone={m.confirmed ? "good" : "wait"}>
                      {t(m.confirmed ? "Confirmed" : "Open")}
                    </State>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </DeskSection>
      </section>
      {client && (
        <Accept
          {...{ d, lang, t }}
          c={client}
          close={() => accept(null)}
          done={() => {
            accept(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </>,
  );
}
function Accept({ d, c, lang, t, close, done }) {
  const { busy, send, error } = useSend("fin/gst/", t);
  return (
    <FormSheet
      heading={c.partnerName}
      help="Enter what the cash ledger of the portal shows after you accepted the GST that this client cut."
      label="Save"
      {...{ close, t, busy, error }}
      run={(f) =>
        send(
          "tds-credit",
          "POST",
          {
            gstin: d.gstin,
            month: d.month,
            partnerCode: c.partnerCode,
            ...Object.fromEntries(heads.map((h) => [h, paise(f[h])])),
          },
          done,
        )
      }
    >
      <p className="accNote">
        {say(lang, "Waiting: {amount}", { amount: money(c.waitingPaise) })}
      </p>
      {heads.map((h) => (
        <label key={h}>
          {taxHeads[h] + " (₹)"}
          <input
            type="number"
            name={h}
            inputMode="decimal"
            min="0"
            step="0.01"
          />
        </label>
      ))}
    </FormSheet>
  );
}
