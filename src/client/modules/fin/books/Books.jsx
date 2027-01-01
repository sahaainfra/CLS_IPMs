import {
  Banknote,
  BookOpenText,
  FileText,
  Landmark,
  ReceiptIndianRupee,
  ScrollText,
} from "lucide-react";
import { useState } from "react";
import {
  books,
  booksPath,
  creditWords,
  vouchersPath,
  voucherType,
  voucherTypes,
} from "../../../../shared/finBooks";
import { postingModules } from "../../../../shared/finPostings";
import { cash } from "../../../../shared/rupees";
import { say } from "../../../../shared/words/say";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { Journal } from "../Postings";
import { fullDate } from "../words";
import {
  AccountTable,
  bookText,
  Days,
  Files,
  Link,
  Loaded,
  narration,
  Pages,
  Paper,
  State,
} from "./parts";
// The books of account: what an auditor reads first. Every line opens its
// voucher, and the voucher opens its paper.
const icons = {
  day: BookOpenText,
  cash: Banknote,
  bank: Landmark,
  journal: ScrollText,
  sales: ReceiptIndianRupee,
  purchase: FileText,
};
export const voucherStates = {
  POSTED: ["Posted", "good"],
  REVERSED: ["Reversed", "off"],
  REVERSAL: ["Reversal", "off"],
};
export default function Books({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = bookText(lang),
    book = Object.hasOwn(books, route.q || "day") ? route.q || "day" : "day";
  return (
    <div className="accPage bookPage" data-book={book}>
      <PageHeader
        title={t("Books of account")}
        parent={t("Accounts")}
        t={t}
        glyph={<BookOpenText />}
        back={() => go("/home", "All", "", scope)}
      />
      <DeskTabs label={t("Books of account")}>
        {Object.entries(books).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={book === key}
            onClick={() =>
              go(booksPath, "All", "", scope, key === "day" ? {} : { q: key })
            }
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      <Book key={book} {...{ book, lang, t, go, hasPath, scope }} />
    </div>
  );
}
function Book({ book, lang, t, go, hasPath, scope }) {
  const [q, choose] = useState(/** @type {any} */ ({})),
    [page, turn] = useState(1),
    [voucher, open] = useState(null),
    set = (more) => {
      turn(1);
      choose((x) => ({ ...x, ...more }));
    },
    path = "fin/books/" + book,
    query = { projectId: scope || "all", ...q },
    answer = useServerData(
      true,
      path,
      "",
      { ...query, page: String(page) },
      "",
      true,
    ),
    tools = { t, lang, go, hasPath, scope },
    d = answer.data;
  return (
    <>
      <section className="accCard">
        <Days
          from={q.from ?? d?.from}
          to={q.to ?? d?.to}
          set={(more) =>
            // The day book is read day by day: another first day moves the last one.
            set(
              book === "day" && more.from && (q.to ?? d?.to) < more.from
                ? { ...more, to: more.from }
                : { from: q.from ?? d?.from, to: q.to ?? d?.to, ...more },
            )
          }
          t={t}
        >
          <label>
            {t("GST registration")}
            <select
              value={q.gstin ?? ""}
              onChange={(e) => set({ gstin: e.target.value || undefined })}
            >
              <option value="">{t("All")}</option>
              {(d?.gstins ?? []).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {book === "journal" && (
            <button
              type="button"
              aria-pressed={q.manual === "true"}
              onClick={() =>
                set({ manual: q.manual === "true" ? undefined : "true" })
              }
            >
              {t("Only manual vouchers")}
            </button>
          )}
          {d && !(d.hidden || d.accounts?.some((x) => x.hidden)) && (
            <Files
              path={path}
              name={"book-" + book + "-" + d.to}
              query={{ ...query, from: d.from, to: d.to }}
              {...{ lang, t }}
            />
          )}
        </Days>
      </section>
      <Loaded of={answer} t={t}>
        {(x) =>
          x.accounts ? (
            <Accounts {...{ x, open, tools, turn, page }} />
          ) : x.totals ? (
            <Register {...{ x, open, tools }} />
          ) : (
            <Vouchers {...{ x, open, tools, turn }} />
          )
        }
      </Loaded>
      {voucher && (
        <Journal
          key={voucher}
          id={voucher}
          close={() => open(null)}
          read={open}
          {...{ lang, t }}
        />
      )}
    </>
  );
}
function Vouchers({ x, open, tools, turn }) {
  const { t, go, scope, hasPath } = tools;
  return (
    <section className="accCard">
      <DeskSection title={t("Vouchers")} icon={icons[x.book]} count={x.count}>
        {!x.rows.length ? (
          <p className="accNote bookEmpty">{t("No voucher in these days")}</p>
        ) : (
          <div className="accTable bookTable">
            <table>
              <thead>
                <tr>
                  <th>{t("Voucher")}</th>
                  <th>{t("Type")}</th>
                  <th>{t("Narration")}</th>
                  <th className="num">{t("Dr and Cr")}</th>
                  <th>{t("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {x.rows.map((r) => (
                  <tr key={r.id} data-voucher={r.number}>
                    <th scope="row">
                      <Link onClick={() => open(r.id)}>{r.number}</Link>
                      {x.from !== x.to && <small>{fullDate(r.day)}</small>}
                    </th>
                    <td data-name={t("Type")}>
                      <span>
                        {t(voucherTypes[r.type])}
                        <small>
                          {r.reason
                            ? t("Manual") + " · " + r.maker
                            : t(postingModules[r.module] ?? r.module)}
                        </small>
                      </span>
                    </td>
                    <td className="bookWords">
                      <span>
                        {narration(r.narration, t)}
                        <small>
                          {r.paper?.type === voucherType &&
                          hasPath(vouchersPath) ? (
                            <Link
                              onClick={() =>
                                go(vouchersPath, "All", r.paper.id, scope)
                              }
                            >
                              {r.sourceNo}
                            </Link>
                          ) : (
                            <Paper paper={r.paper} no={null} tools={tools} />
                          )}
                          {r.reason && t(r.reason)}
                        </small>
                      </span>
                    </td>
                    <td className="num" data-name={t("Dr and Cr")}>
                      {r.amountPaise == null
                        ? t("Hidden")
                        : cash(r.amountPaise)}
                    </td>
                    <td data-name={t("Status")}>
                      <State tone={voucherStates[r.state][1]}>
                        {t(voucherStates[r.state][0])}
                      </State>
                    </td>
                  </tr>
                ))}
                <tr className="postTotal">
                  <th scope="row">{t("Total")}</th>
                  <td data-none />
                  <td data-none />
                  <td className="num" data-name={t("Dr and Cr")} data-total>
                    {x.totalPaise == null ? t("Hidden") : cash(x.totalPaise)}
                  </td>
                  <td data-none />
                </tr>
              </tbody>
            </table>
          </div>
        )}
        <Pages page={x.page} more={x.more} {...{ turn, t }} />
      </DeskSection>
    </section>
  );
}
function Accounts({ x, open, tools, turn, page }) {
  const { t, lang } = tools;
  return (
    <>
      {x.accounts.map((a) => (
        <section className="accCard" key={a.key} data-account={a.key}>
          <DeskSection
            title={
              a.bank
                ? [a.bank.name ? t(a.bank.name) : a.bank.code, a.bank.code]
                    .filter((w, i, all) => all.indexOf(w) === i)
                    .join(" · ")
                : t(a.accountName) +
                  (x.book === "bank" ? " · " + t("bank not named") : "")
            }
            icon={icons[x.book]}
            count={a.count}
          >
            {x.book === "bank" && (
              <p className="accNote bookTold">
                {a.bank && (
                  <>
                    {say(lang, "Account ending {last}", { last: a.bank.last4 })}{" "}
                    <State tone="off">{t("Not reconciled yet")}</State>
                  </>
                )}
                {!a.bank &&
                  t("These lines do not say which bank account they are on")}
              </p>
            )}
            <AccountTable
              x={a}
              from={x.from}
              to={x.to}
              open={open}
              tools={tools}
            />
          </DeskSection>
        </section>
      ))}
      <Pages
        page={page}
        more={x.accounts.some((a) => a.more)}
        {...{ turn, t }}
      />
    </>
  );
}
const taxes = [
  ["Taxable value", "taxablePaise"],
  ["CGST", "cgstPaise"],
  ["SGST", "sgstPaise"],
  ["IGST", "igstPaise"],
  ["Total", "totalPaise"],
];
const creditTones = { CREDIT: "good", PART: "off", BLOCKED: "bad" };
function Register({ x, tools }) {
  const { t, go, scope, hasPath } = tools,
    sales = x.book === "sales";
  return (
    <section className="accCard">
      <DeskSection
        title={t(books[x.book])}
        icon={icons[x.book]}
        count={x.count}
      >
        {!x.rows.length ? (
          <p className="accNote bookEmpty">
            {t(
              sales
                ? "No tax invoice yet. Certified bills of clients stand in the day book"
                : "No approved bill in these days",
            )}
          </p>
        ) : (
          <div className="accTable bookTable bookTax">
            <table>
              <thead>
                <tr>
                  <th>{t("Bill")}</th>
                  {taxes.map(([label]) => (
                    <th key={label} className="num">
                      {t(label)}
                    </th>
                  ))}
                  {!sales && <th>{t("GST credit")}</th>}
                </tr>
              </thead>
              <tbody>
                {x.rows.map((r) => (
                  <tr key={r.id} data-bill={r.number}>
                    <th scope="row">
                      {r.type === "PI" && hasPath("/finance/payables") ? (
                        <Link
                          onClick={() =>
                            go("/finance/payables", "All", r.id, scope)
                          }
                        >
                          {r.number}
                        </Link>
                      ) : (
                        <span>{r.number}</span>
                      )}
                      <small>
                        {[r.party, r.invoiceNo, fullDate(r.day)]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                      <small>{r.partyGstin ?? t("Not registered")}</small>
                    </th>
                    {taxes.map(([label, k]) => (
                      <td
                        key={k}
                        className="num"
                        data-name={t(label)}
                        data-none={!r[k] || undefined}
                      >
                        {r[k] ? cash(r[k]) : "—"}
                      </td>
                    ))}
                    {!sales && (
                      <td data-name={t("GST credit")}>
                        <span>
                          <State tone={creditTones[r.credit]}>
                            {t(creditWords[r.credit])}
                          </State>
                          {r.creditPaise !== 0 && (
                            <small>{cash(r.creditPaise)}</small>
                          )}
                        </span>
                      </td>
                    )}
                  </tr>
                ))}
                {x.byGstin.map((g) => (
                  <tr key={g.gstin} className="postTotal" data-gstin={g.gstin}>
                    <th scope="row">{g.gstin ?? t("Not registered")}</th>
                    {taxes.map(([label, k]) => (
                      <td key={k} className="num" data-name={t(label)}>
                        {cash(g[k])}
                      </td>
                    ))}
                    {!sales && (
                      <td data-name={t("GST credit")}>{cash(g.creditPaise)}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!sales && x.rows.length > 0 && (
          <p className="accNote">
            {t("The credit is checked with GSTR-2B on the GST page")}
          </p>
        )}
      </DeskSection>
    </section>
  );
}
