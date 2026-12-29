import { cash } from "../../../shared/rupees";
import { fullDate } from "../../../shared/longDate";
import { spoken } from "./closingParts";
import { Word } from "./labourParts";
const share = (bp) => (bp == null ? "" : (bp / 100).toFixed(2) + " %"),
  amount = (milli, unit = "") =>
    (
      (milli / 1000).toLocaleString("en-IN", {
        minimumFractionDigits: 3,
        maximumFractionDigits: 3,
      }) +
      " " +
      unit
    ).trim();
const numbers = ["money", "quantity", "percent"],
  signs = {
    "On hold": "bad",
    "Not on a bill yet": "bad",
    Overdue: "bad",
    Approved: "good",
    Paid: "good",
  };
// What an entry of the account says, in the language of the reader.
function told(r, t) {
  if (r.kind === "OPENING")
    return r.certified
      ? t(
          "Before the ERP: certified {amount} to {bills}. Payments come from the opening balance of Finance",
          { amount: cash(r.certified), bills: r.upTo },
        )
      : t("Balance before this period");
  if (r.kind === "CLOSING")
    return r.hold
      ? t("Payable, on hold: {words}", { words: r.hold })
      : t("Payable");
  if (r.kind === "BILL") {
    const plus = r.parts.filter((p) => p.paise > 0),
      less = r.parts.filter((p) => p.paise < 0),
      list = (rows) =>
        rows
          .map((p) => spoken(t, p.name) + " " + cash(Math.abs(p.paise)))
          .join(", ");
    return (
      "RA " +
      r.running +
      ": " +
      list(plus) +
      (less.length ? ". " + t("Less") + ": " + list(less) : "")
    );
  }
  if (r.kind === "NOTE")
    return (
      r.words +
      " · " +
      (r.taken
        ? t("Taken on {bill}", { bill: r.taken })
        : t("Not on a bill yet"))
    );
  return t(r.description);
}
function cell(r, c, t) {
  const v = r[c.key];
  if (r[c.key + "Word"] && v == null) return t(r[c.key + "Word"]);
  if (c.key === "description") return told(r, t);
  if (c.key === "document" && ["OPENING", "CLOSING"].includes(r.kind))
    return t(v);
  if (v == null || v === "") return "";
  if (c.type === "money") return cash(v);
  if (c.type === "quantity") return amount(v);
  if (c.type === "percent") return share(v);
  if (c.type === "day") return fullDate(v);
  if (
    ["status", "kindWord", "deposited", "certificate", "credit"].includes(c.key)
  )
    return t(v);
  return spoken(t, v);
}
// A record opens from its number.
const linked = (r, c) =>
  r.link && ["document", "bill", "order", "invoice"].includes(c.key);
const open = (r) => () => {
  location.hash = r.link;
};
// How a row reads on a phone: name, what it is, amount and word.
const short = {
  account: (r, t) => ({
    name:
      r.document === "Opening" || r.document === "Closing"
        ? t(r.document)
        : r.document,
    about:
      r.kind === "BILL"
        ? [
            "RA " + r.running,
            t("Credit|account") + " " + cash(r.credit),
            t("Debit") + " " + cash(r.debit),
          ].join(" · ")
        : told(r, t),
    money:
      r.kind === "CLOSING" || r.kind === "OPENING"
        ? r.balance
        : (r.credit ?? 0) - (r.debit ?? 0) || null,
    note: r.balanceWord
      ? t(r.balanceWord)
      : r.balance != null && !["OPENING", "CLOSING"].includes(r.kind)
        ? t("Balance") + " " + cash(r.balance)
        : "",
  }),
  billwise: (r, t) => ({
    name: r.bill + " · " + r.ra,
    about: [
      r.firm,
      t("Gross") + " " + cash(r.gross),
      t("Taken off") + " " + cash(r.gross + r.gst - r.net),
    ].join(" · "),
    money: r.net,
    word: r.status,
  }),
  workorder: (r, t) => ({
    name: r.order,
    about:
      r.work +
      " · " +
      t("Billed") +
      " " +
      amount(r.billedQty) +
      " / " +
      amount(r.orderedQty, r.unit),
    money: r.billed,
    note: t("{amount} to bill", { amount: cash(r.balance) }),
  }),
  retention: (r, t) => ({
    name: r.document === "Before the ERP" ? t(r.document) : r.document,
    about: r.order + " · " + t(r.kindWord),
    money: (r.plus ?? 0) - (r.minus ?? 0),
    note: t("Balance") + " " + cash(r.balance),
  }),
  recoveries: (r, t) => ({
    name: r.document,
    about: [t(r.kindWord), r.words].filter(Boolean).join(" · "),
    money: r.amount,
    word: r.bill ? null : r.status,
    note: r.bill,
  }),
  tds: (r, t) => ({
    name: r.bill,
    about: [r.firm, r.section, share(r.rateBp), t("Base") + " " + cash(r.base)]
      .filter(Boolean)
      .join(" · "),
    money: r.tds,
    note: r.quarter,
  }),
  gst: (r, t) => ({
    name: r.invoice || t("No invoice yet"),
    day: r.invoiceOn,
    about: [
      r.bill,
      r.firm,
      t("Taxable value") + " " + cash(r.taxable ?? 0),
    ].join(" · "),
    money: (r.cgst ?? 0) + (r.sgst ?? 0) + (r.igst ?? 0),
    note:
      r.difference == null ? "" : t("Difference") + " " + cash(r.difference),
  }),
  material: (r, t) => ({
    name: spoken(t, r.document),
    about: spoken(t, r.detail ?? ""),
    text: amount(r.kind === "RETURN" ? r.returned : r.issued, r.unit),
    note:
      r.kind === "RETURN"
        ? t("Returned")
        : r.excess
          ? t("Excess") + " " + amount(r.excess, r.unit)
          : r.kind === "ITEM"
            ? t("Issued")
            : "",
    word: r.status || null,
  }),
};
short.advance = short.retention;
const Empty = ({ t }) => (
  <p className="noteEmpty" role="status">
    {t("Nothing in this period")}
  </p>
);
const totalKey = {
  account: null,
  billwise: "net",
  workorder: "billed",
  retention: "balance",
  advance: "balance",
  recoveries: "amount",
  tds: "tds",
  gst: "ours",
  material: null,
};
// One table on a wide screen, and rows with the value on the right on a phone.
export function StatementTable({ d, t, phone }) {
  if (!d.rows.length) return <Empty t={t} />;
  if (phone) {
    const total = totalKey[d.kind];
    return (
      <>
        {d.rows.map((r, i) => {
          const x = short[d.kind](r, t),
            Line = r.link ? "button" : "div";
          return (
            <Line
              key={i}
              {...(r.link && { type: "button", onClick: open(r) })}
              className="workRow closingItem stmLine"
              data-total={!!r.total}
            >
              <span>
                <small>
                  {[
                    (x.day ?? r.day) && fullDate(x.day ?? r.day),
                    d.columns[0].key === "project" && r.project,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                <b>{x.name}</b>
                <small>{x.about}</small>
              </span>
              <span className="closingState">
                <b>{x.text ?? (x.money == null ? "" : cash(x.money))}</b>
                {x.word && (
                  <Word
                    t={t}
                    text={x.word}
                    bad={signs[x.word] === "bad"}
                    good={signs[x.word] === "good"}
                  />
                )}
                {x.note && <small>{x.note}</small>}
              </span>
            </Line>
          );
        })}
        {total && (
          <div className="noteRow noteTotal">
            <span>{t("Total")}</span>
            <b>{cash(d.totals[total] ?? 0)}</b>
          </div>
        )}
      </>
    );
  }
  const sums = d.columns.some((c) => d.totals[c.key] != null);
  return (
    <div
      className="stmScroll"
      tabIndex={0}
      role="group"
      aria-label={t(d.title)}
    >
      <table className="noteLog stmTable">
        <thead>
          <tr>
            {d.columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={numbers.includes(c.type) ? "num" : undefined}
              >
                {t(c.label === "Credit" ? "Credit|account" : c.label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {d.rows.map((r, i) => (
            <tr key={i} data-total={!!r.total}>
              {d.columns.map((c) => (
                <td
                  key={c.key}
                  data-key={c.key}
                  className={numbers.includes(c.type) ? "num" : undefined}
                >
                  {linked(r, c) ? (
                    <button
                      type="button"
                      className="noteOpen"
                      onClick={open(r)}
                    >
                      {cell(r, c, t)}
                    </button>
                  ) : c.key === "status" && r.status ? (
                    <Word
                      t={t}
                      text={r.status}
                      bad={signs[r.status] === "bad"}
                      good={signs[r.status] === "good"}
                    />
                  ) : (
                    cell(r, c, t)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {sums && d.kind !== "account" && (
          <tfoot>
            <tr>
              {d.columns.map((c, i) => (
                <td
                  key={c.key}
                  className={numbers.includes(c.type) ? "num" : undefined}
                >
                  {i ? cell(d.totals, c, t) : t("Total")}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
