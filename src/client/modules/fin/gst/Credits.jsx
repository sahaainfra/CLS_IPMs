import { ListChecks, ReceiptText, Search } from "lucide-react";
import { useDeferredValue, useState } from "react";
import {
  creditType,
  heads,
  itcTone,
  itcWordsOf,
  taxHeads,
} from "../../../../shared/gstLedgers";
import { say } from "../../../../shared/words/say";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { usePhone } from "../../../platform/workdesk/PageHeader";
import { useSend } from "../../proc/parts";
import { monthWord } from "../centres/parts";
import { FormSheet, paise, Reason, Wait } from "../Payments";
import { fullDate } from "../words";
import { money, State, Tiles } from "./parts";
const whyOf = (r, t) => [r.why, r.head].filter(Boolean).map(t).join(": ");
// The input tax credit of a month, paper by paper, with its word.
export function Credits({ tools, frame }) {
  const { lang, t, gstin, month } = tools,
    wide = !usePhone(899),
    [version, refresh] = useState(0),
    [word, choose] = useState(""),
    [search, type] = useState(""),
    [page, turn] = useState(1),
    [sheet, open] = useState(null),
    wanted = useDeferredValue(search.trim()),
    { data: d, error } = useServerData(
      true,
      "fin/gst/itc",
      "",
      {
        month,
        page,
        ...(gstin && { gstin }),
        ...(word && { word }),
        ...(wanted && { search: wanted }),
      },
      String(version),
      true,
    ),
    done = () => {
      open(null);
      refresh((n) => n + 1);
    };
  if (!d) return frame(null, <Wait {...{ error, t }} />);
  const acts = (r) =>
    d.can.edit &&
    r.word === "HELD" &&
    r.totalPaise > 0 &&
    !d.asked.some((m) => m.sourceId === r.id) && (
      <span className="prunActs">
        <button
          type="button"
          className="prunSmall"
          onClick={() => open({ kind: "statement", r })}
        >
          {t("It is in GSTR-2B")}
        </button>
        <button
          type="button"
          className="prunSmall"
          onClick={() => open({ kind: "override", r })}
        >
          {t("Claim with a reason")}
        </button>
      </span>
    );
  // A wrong mark is taken back where the eligible ones are chosen alone.
  const back = (r) =>
    d.can.edit &&
    word === "ELIGIBLE" &&
    r.marked && (
      <span className="prunActs">
        <button
          type="button"
          className="prunSmall"
          onClick={() => open({ kind: "undo", r })}
        >
          {t("It is not in GSTR-2B")}
        </button>
      </span>
    );
  return frame(
    d,
    <>
      <Tiles
        t={t}
        rows={Object.keys(itcWordsOf)
          .filter(
            (w) => d.words[w] || ["ELIGIBLE", "HELD", "BLOCKED"].includes(w),
          )
          .map((w) => [
            itcWordsOf[w],
            money(d.words[w]?.totalPaise ?? 0),
            d.words[w] ? itcTone[w] : "",
            say(lang, "{n} invoices", {
              n: d.words[w]?.count ?? 0,
              count: d.words[w]?.count ?? 0,
            }),
          ])}
      />
      {d.unpaid.reversed + d.unpaid.reclaimed > 0 && (
        <div className="accCard gstAsk" role="status">
          <p>
            {say(
              lang,
              "Not paid in {days} days: {n} invoices give their credit back. Paid after that: {m} are claimed again.",
              {
                days: d.unpaid.days,
                n: d.unpaid.reversed,
                m: d.unpaid.reclaimed,
                count: d.unpaid.reversed,
              },
            )}
          </p>
          {d.can.edit && (
            <button
              type="button"
              className="prunSmall"
              onClick={() => open({ kind: "unpaid" })}
            >
              {t("Enter them")}
            </button>
          )}
        </div>
      )}
      <div className="gstBar">
        <label className="gstSearch">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label={t("Search invoice or supplier")}
            placeholder={t("Search invoice or supplier")}
            value={search}
            onChange={(e) => {
              type(e.target.value);
              turn(1);
            }}
          />
        </label>
        <select
          aria-label={t("Word")}
          value={word}
          onChange={(e) => {
            choose(e.target.value);
            turn(1);
          }}
        >
          <option value="">{t("All")}</option>
          {Object.entries(itcWordsOf).map(([k, label]) => (
            <option key={k} value={k}>
              {t(label)}
            </option>
          ))}
        </select>
        {d.can.common && (
          <button
            type="button"
            className="prunSmall"
            onClick={() => open({ kind: "common" })}
          >
            {t("Common credit")}
          </button>
        )}
      </div>
      <section className="accCard">
        <DeskSection title={t("ITC by word")} icon={ListChecks} count={d.count}>
          {!d.rows.length ? (
            <p className="accNote">{t("No credit in this month")}</p>
          ) : wide ? (
            <div className="accTable gstTable">
              <table>
                <thead>
                  <tr>
                    <th>{t("Word")}</th>
                    <th>{t("Invoice")}</th>
                    <th>{t("Supplier")}</th>
                    {heads.map((h) => (
                      <th key={h} className="num">
                        {taxHeads[h]}
                      </th>
                    ))}
                    <th className="num">{t("ITC")}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.rows.map((r, i) => (
                    <tr
                      key={r.id + r.word + i}
                      data-invoice={r.invoiceNo}
                      data-word={r.word}
                    >
                      <td>
                        <State tone={itcTone[r.word]}>
                          {t(itcWordsOf[r.word])}
                        </State>
                      </td>
                      <th scope="row">
                        {r.invoiceNo}
                        <small>{r.no + " · " + fullDate(r.day)}</small>
                      </th>
                      <td>
                        {r.partner ?? "—"}
                        {r.why && <small>{whyOf(r, t)}</small>}
                        {acts(r) || back(r)}
                      </td>
                      {heads.map((h) => (
                        <td key={h} className="num postMoney">
                          {money(r[h])}
                        </td>
                      ))}
                      <td className="num postMoney">{money(r.totalPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ul className="accLevels gstCredits">
              {d.rows.map((r, i) => (
                <li
                  key={r.id + r.word + i}
                  data-invoice={r.invoiceNo}
                  data-word={r.word}
                >
                  <span>
                    <b>{r.invoiceNo}</b>
                    <small>
                      {[r.partner, fullDate(r.day), whyOf(r, t)]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                    {acts(r) || back(r)}
                  </span>
                  <span className="payEnd">
                    <b className="postMoney">{money(r.totalPaise)}</b>
                    <State tone={itcTone[r.word]}>
                      {t(itcWordsOf[r.word])}
                    </State>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {d.pages > 1 && (
            <div className="gstPages">
              <button
                type="button"
                className="prunSmall"
                disabled={d.page === 1}
                onClick={() => turn(d.page - 1)}
              >
                {t("Previous")}
              </button>
              <span>{d.page + " / " + d.pages}</span>
              <button
                type="button"
                className="prunSmall"
                disabled={d.page === d.pages}
                onClick={() => turn(d.page + 1)}
              >
                {t("Next")}
              </button>
            </div>
          )}
        </DeskSection>
      </section>
      {d.asked.length > 0 && (
        <section className="accCard">
          <DeskSection
            title={t("Exceptions that wait for approval")}
            icon={ReceiptText}
            count={d.asked.length}
          >
            <ul className="accLevels gstCredits">
              {d.asked.map((m) => (
                <li key={m.id} data-asked={m.number}>
                  <span>
                    <b>{m.invoiceNo}</b>
                    <small>
                      {[
                        m.number,
                        m.partner,
                        monthWord(m.month, lang),
                        m.reason,
                      ].join(" · ")}
                    </small>
                    <span className="prunActs">
                      <button
                        type="button"
                        className="prunSmall"
                        onClick={() => open({ kind: "asked", m })}
                      >
                        {t("Open")}
                      </button>
                    </span>
                  </span>
                  <span className="payEnd">
                    <b className="postMoney">{money(m.totalPaise)}</b>
                    <State tone="wait">
                      {t(
                        m.state === "RETURNED"
                          ? "Sent back"
                          : "Waiting for approval",
                      )}
                    </State>
                  </span>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      )}
      {sheet && (
        <Sheet {...{ sheet, d, lang, t, done }} close={() => open(null)} />
      )}
    </>,
  );
}
function Sheet({ sheet: { kind, r, m }, d, lang, t, close, done }) {
  const { busy, send, error } = useSend("fin/gst/", t),
    at = { gstin: d.gstin, month: d.month },
    form = { close, t, busy, error };
  if (kind === "asked")
    return (
      <Overlay title={m.invoiceNo} close={close} t={t}>
        <div className="accAbout">
          <dl className="gstLines">
            {[
              [t("Supplier"), m.partner],
              [t("ITC"), money(m.totalPaise)],
              [t("Month"), monthWord(m.month, lang)],
              [t("Reason"), m.reason],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <ApprovalProtocol
            docType={creditType}
            docId={m.id}
            language={lang}
            onChange={done}
          />
        </div>
      </Overlay>
    );
  if (kind === "undo")
    return (
      <FormSheet
        {...form}
        heading={r.invoiceNo}
        help="The mark is taken back and the credit is held again until the invoice is in GSTR-2B."
        label="It is not in GSTR-2B"
        run={() =>
          send("itc/statement/undo", "POST", { ...at, paper: r.id }, done)
        }
      >
        <p className="accNote">
          {[r.partner, money(r.totalPaise)].join(" · ")}
        </p>
      </FormSheet>
    );
  if (kind === "statement")
    return (
      <FormSheet
        {...form}
        heading={r.invoiceNo}
        help="Say it only when you saw this invoice in the GSTR-2B of the month. Its credit counts from this month and its GST can be paid to the supplier."
        label="It is in GSTR-2B"
        run={() =>
          send("itc/statement", "POST", { ...at, papers: [r.id] }, done)
        }
      >
        <p className="accNote">
          {[r.partner, money(r.totalPaise), monthWord(d.month, lang)].join(
            " · ",
          )}
        </p>
      </FormSheet>
    );
  if (kind === "override")
    return (
      <FormSheet
        {...form}
        heading={r.invoiceNo}
        help="The credit is claimed although it is not in GSTR-2B. The Accounts Manager and the CFO approve it. Confirm with the tax adviser."
        label="Send for approval"
        run={(f) =>
          send(
            "itc/override",
            "POST",
            { ...at, paper: r.id, reason: f.reason },
            done,
          )
        }
      >
        <p className="accNote">
          {[r.partner, money(r.totalPaise), monthWord(d.month, lang)].join(
            " · ",
          )}
        </p>
        <Reason t={t} />
      </FormSheet>
    );
  if (kind === "common")
    return (
      <FormSheet
        {...form}
        heading="Common credit"
        help="Credit that serves taxable and exempt supplies goes back by the share of the exempt ones in the turnover of the month."
        label="Save"
        run={(f) =>
          send(
            "itc/common",
            "POST",
            {
              ...at,
              exemptPaise: paise(f.exempt),
              turnoverPaise: paise(f.turnover),
              credit: Object.fromEntries(heads.map((h) => [h, paise(f[h])])),
            },
            done,
          )
        }
      >
        <label>
          {t("Exempt supplies of the month (₹)")}
          <input
            type="number"
            name="exempt"
            inputMode="decimal"
            min="0"
            step="0.01"
            required
          />
        </label>
        <label>
          {t("Turnover of the month (₹)")}
          <input
            type="number"
            name="turnover"
            inputMode="decimal"
            min="0"
            step="0.01"
            required
          />
        </label>
        {heads.map((h) => (
          <label key={h}>
            {say(lang, "Common credit, {head} (₹)", { head: taxHeads[h] })}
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
  return (
    <FormSheet
      {...form}
      heading="Credit by the payment of the supplier"
      help="The credit of an invoice goes back by the part that is unpaid, and is claimed again with its payment."
      label="Enter them"
      run={() => send("itc/unpaid", "POST", at, done)}
    >
      <dl className="gstLines">
        {[
          [t("Reversed, not paid in time"), d.unpaid.reversed],
          [t("Re-claimed"), d.unpaid.reclaimed],
          [t("Credit less by"), money(d.unpaid.totalPaise)],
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
