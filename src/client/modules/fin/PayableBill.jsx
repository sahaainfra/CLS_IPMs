import {
  BadgePercent,
  ClipboardCheck,
  FileText,
  Image as Photo,
  MessageCircleQuestion,
  Scale,
} from "lucide-react";
import { useState } from "react";
import {
  apKinds,
  billEntity,
  billHolds,
  expenseHeads,
  itcTones,
  matchWord,
  matchWords,
} from "../../../shared/payables";
import { gstinStates } from "../../../shared/partners";
import { cash } from "../../../shared/rupees";
import { say } from "../../../shared/words/say";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { useSend } from "../proc/parts";
import { Badge, BillWord, msmeWord } from "./Payables";
import { finText, fullDate } from "./words";
// One bill, line by line beside its order and its receipt, with the word of
// each figure, the credit of its GST, its TDS, its photo and its approval.
const quantity = (milli) =>
  milli == null
    ? "—"
    : (milli / 1000).toLocaleString("en-IN", {
        minimumFractionDigits: 3,
        maximumFractionDigits: 3,
      });
const money = (n) => (n == null ? "—" : cash(n));
// "Section 17(5): Food and refreshments", or the words of a person.
const reasonWord = (text, lang, t) => {
  const name = /^Section 17\(5\): (.+)$/.exec(text)?.[1];
  return name ? say(lang, "Section 17(5): {name}", { name: t(name) }) : t(text);
};
const wordFor = (words, keys) => words.find((w) => keys.includes(w.key));
const quantityWords = [
    "QUANTITY",
    "NO_GRN",
    "NOT_ON_ORDER",
    "BILLED",
    "PO_NOT_READY",
    "HOURS",
    "DAYS",
    "MONTHS",
    "VOLUME",
    "NO_TRIPS",
    "SERVICE_OPEN",
  ],
  rateWords = ["RATE"],
  taxWords = ["TAX_CODE", "HSN"];
// The columns of the two papers beside the invoice.
const papers = {
  GOODS: ["Order", "GRN"],
  HIRE: ["Order", "Machine log"],
  SERVICE: ["Order", "Service done"],
  DIRECT: ["Order", "GRN"],
};
const Word = ({ w, lang, t }) => (
  <Badge tone={w ? "bad" : "good"}>
    {w ? matchWord(w, (k, v) => say(lang, k, v)) : t("Matched")}
  </Badge>
);
/** Order, receipt and invoice side by side. */
export function MatchTable({ bill: b, lang, t }) {
  const [order, receipt] = papers[b.kind],
    direct = b.kind === "DIRECT",
    one = b.lines.length === 1 ? b.lines[0].match : null;
  return (
    <div className="accTable payMatch">
      <table>
        <thead>
          <tr>
            <th>{t("Line")}</th>
            {!direct && <th className="num">{one?.orderNo ?? t(order)}</th>}
            {!direct && <th className="num">{one?.grnNo ?? t(receipt)}</th>}
            <th className="num">{t("Invoice")}</th>
            <th>{t("Result")}</th>
          </tr>
        </thead>
        {b.lines.map((l) => {
          const words = l.match.words ?? [],
            find = (keys) => wordFor(words, keys);
          return (
            <tbody key={l.id} data-line={l.position}>
              <tr>
                <th scope="row">
                  {l.description}
                  <small>
                    {[
                      l.unit,
                      !one && l.match.orderNo,
                      !one && l.match.grnNo,
                      l.month,
                      l.wbsCode && direct && l.wbsCode,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </th>
                {!direct && (
                  <td className="num">{quantity(l.match.orderedMilli)}</td>
                )}
                {!direct && (
                  <td className="num">{quantity(l.match.receivedMilli)}</td>
                )}
                <td className="num">{quantity(l.quantityMilli)}</td>
                <td>
                  {direct ? (
                    <Badge>{t(matchWords.NO_CHECK.label)}</Badge>
                  ) : (
                    <Word w={find(quantityWords)} {...{ lang, t }} />
                  )}
                </td>
              </tr>
              {l.match.log && <LogRow {...{ l, lang, t }} />}
              {b.taxablePaise != null && !direct && (
                <tr>
                  <th scope="row">{t("Rate")}</th>
                  <td className="num postMoney">
                    {money(l.match.orderRatePaise)}
                  </td>
                  <td />
                  <td className="num postMoney">{money(l.ratePaise)}</td>
                  <td>
                    {l.match.orderRatePaise != null && (
                      <Word w={find(rateWords)} {...{ lang, t }} />
                    )}
                  </td>
                </tr>
              )}
              {b.taxablePaise != null && (
                <tr>
                  <th scope="row">{t("Taxable")}</th>
                  {!direct && (
                    <td className="num postMoney">{money(l.match.okPaise)}</td>
                  )}
                  {!direct && <td />}
                  <td className="num postMoney">{money(l.taxablePaise)}</td>
                  <td>
                    {l.match.overPaise > 0 ? (
                      <Badge tone="bad">
                        {t("Too much")} {cash(l.match.overPaise)}
                      </Badge>
                    ) : null}
                  </td>
                </tr>
              )}
              {b.taxablePaise != null && (
                <tr>
                  <th scope="row">
                    {t("GST")} {l.gstCode ?? ""}
                    {find(taxWords) && (
                      <small>
                        <Word w={find(taxWords)} {...{ lang, t }} />
                      </small>
                    )}
                  </th>
                  {!direct && <td />}
                  {!direct && <td />}
                  <td className="num postMoney">
                    {money(l.gstPaise || l.reversePaise)}
                  </td>
                  <td>
                    <Badge tone={itcTones[l.credit]}>{t(l.creditWord)}</Badge>
                    {l.creditReason && <small>{reasonWord(l.creditReason, lang, t)}</small>}
                  </td>
                </tr>
              )}
            </tbody>
          );
        })}
        {b.totalPaise != null && (
          <tbody>
            {b.roundingPaise !== 0 && (
              <tr>
                <th scope="row">{t("Rounding")}</th>
                {!direct && <td />}
                {!direct && <td />}
                <td className="num postMoney">{money(b.roundingPaise)}</td>
                <td />
              </tr>
            )}
            <tr className="postTotal">
              <th scope="row">{t("Total")}</th>
              {!direct && <td />}
              {!direct && <td />}
              <td className="num postMoney">{money(b.totalPaise)}</td>
              <td className="postMoney">
                {!direct && (
                  <>
                    {t("Difference")} {cash(b.overPaise)}
                  </>
                )}
              </td>
            </tr>
          </tbody>
        )}
      </table>
    </div>
  );
}
const logWords = (l, lang, t) => {
  const g = l.match.log,
    hours = (n) => (n / 1000).toLocaleString("en-IN");
  return [
    say(lang, "{hours} hours on {days} days", {
      hours: hours(g.hoursMilli),
      days: g.days,
    }),
    g.idleMilli > 0 &&
      say(lang, g.paidIdle ? "{n} idle hours, paid" : "{n} idle hours, not paid", {
        n: hours(g.idleMilli),
      }),
    g.minimumMilli > 0 &&
      say(lang, "At least {n}", { n: hours(g.minimumMilli) }),
    g.waiting > 0 && say(lang, "{n} logs not certified", { n: g.waiting }),
    t("Diesel") + ": " + t(g.diesel),
  ]
    .filter(Boolean)
    .join(" · ");
};
const LogRow = ({ l, lang, t }) => (
  <tr>
    <td colSpan={5} className="payLog">
      <small>{logWords(l, lang, t)}</small>
    </td>
  </tr>
);
// The same match as a list of short rows, for a phone.
function MatchList({ bill: b, lang, t }) {
  return (
    <ul className="accLevels payChecks">
      {b.lines.map((l) => {
        const words = l.match.words ?? [],
          first = words.find((w) => matchWords[w.key].hold);
        return [
          <li key={l.id} data-line={l.position}>
            <span>
              <b>
                {[l.match.orderNo, l.match.grnNo].filter(Boolean).join(" · ") ||
                  l.description}
              </b>
              {(l.match.orderNo || l.match.grnNo) && (
                <small>{l.description}</small>
              )}
              <small>
                {quantity(l.quantityMilli)} {l.unit}
                {l.ratePaise != null && " × " + cash(l.ratePaise)}
              </small>
              {l.match.receivedMilli != null && (
                <small>
                  {t(papers[b.kind][1])}: {quantity(l.match.receivedMilli)}
                </small>
              )}
              {l.match.log && <small>{logWords(l, lang, t)}</small>}
            </span>
            {b.kind === "DIRECT" ? (
              <Badge>{t(matchWords.NO_CHECK.label)}</Badge>
            ) : (
              <Word w={first} {...{ lang, t }} />
            )}
          </li>,
          l.gstPaise != null && (
            <li key={l.id + "gst"}>
              <span>
                <b>
                  {t("GST")} {cash(l.gstPaise || l.reversePaise)}
                </b>
                {l.creditReason && <small>{reasonWord(l.creditReason, lang, t)}</small>}
              </span>
              <Badge tone={itcTones[l.credit]}>{t(l.creditWord)}</Badge>
            </li>
          ),
        ];
      })}
    </ul>
  );
}
const holdsOf = (b, lang, t) => [
  ...new Set(
    b.holds.map((h) =>
      h.key === "HAND"
        ? t(billHolds.HAND) + ": " + h.reason
        : billHolds[h.key]
          ? t(billHolds[h.key])
          : matchWord(h, (k, v) => say(lang, k, v)),
    ),
  ),
];
/** What a person may do with a bill that waits, as buttons, and the sheet that
 * asks for the words of it. */
function useDecisions({ bill: b, lang, t, done }) {
  const [sheet, open] = useState(null),
    { busy, send, error } = useSend("", t),
    root = "fin/ap/bills/" + b?.id,
    finish = () => {
      open(null);
      done();
    };
  if (!b) return { buttons: [], sheet: null };
  const asked = b.lines.find((l) =>
      l.match.words?.some((w) => matchWords[w.key].ask),
    ),
    button = (key, label, onClick, primary = false) => (
      <button
        key={key}
        type="button"
        className={primary ? "primary" : undefined}
        disabled={busy}
        onClick={onClick}
      >
        {t(label)}
      </button>
    ),
    buttons = [
      b.approval.approve &&
        b.state !== "HELD" &&
        button(
          "approve",
          "Approve",
          () =>
            send(
              "workflow/tasks/" + b.approval.taskId + "/act",
              "POST",
              { action: "approve", comment: "" },
              finish,
            ),
          true,
        ),
      b.can.ask &&
        button("ask", "Ask", () => open("ask"), b.state === "HELD"),
      b.can.note && button("note", "Make debit note", () => open("note")),
      b.can.hold && button("hold", "Hold with reason", () => open("hold")),
      b.can.release &&
        button("release", "Take the hold away", () =>
          send(root + "/release", "POST", {}, finish),
        ),
      b.approval.taskId &&
        button("return", "Send back", () => open("return")),
      b.approval.taskId && button("reject", "Reject", () => open("reject")),
      b.approval.instanceId &&
        button("withdraw", "Withdraw", () =>
          send(
            "workflow/instances/" + b.approval.instanceId + "/withdraw",
            "POST",
            { action: "withdraw", comment: "" },
            finish,
          ),
        ),
    ].filter(Boolean);
  const decide = (action) => (words) =>
    send(
      "workflow/tasks/" + b.approval.taskId + "/act",
      "POST",
      { action, comment: words },
      finish,
    );
  const forms = {
    return: {
      title: "Send back",
      help: "The maker corrects the bill and sends it again",
      label: "Reason",
      send: "Send back",
      run: decide("return"),
    },
    reject: {
      title: "Reject",
      help: "The bill ends here. Its invoice number can be entered again",
      label: "Reason",
      send: "Reject",
      run: decide("reject"),
    },
    ask: {
      title: "Ask",
      help: "The Procurement Manager answers for a rate, the Storekeeper for a quantity and Procurement for the hours of a machine",
      label: "Question",
      optional: true,
      send: "Send the question",
      run: (words) =>
        send(
          root + "/ask",
          "POST",
          { lineId: asked?.id, ...(words && { question: words }) },
          finish,
        ),
    },
    note: {
      title: "Make debit note",
      help: say(lang, "{amount} and its GST go back to the supplier", {
        amount: cash(b.overPaise ?? 0),
      }),
      label: "Reason",
      send: "Make debit note",
      run: (words) => send(root + "/debit-note", "POST", { reason: words }, finish),
    },
    hold: {
      title: "Hold with reason",
      help: "Nobody can approve the bill until the hold is taken away",
      label: "Reason",
      send: "Hold",
      run: (words) => send(root + "/hold", "POST", { reason: words }, finish),
    },
  };
  const f = sheet && forms[sheet];
  return {
    buttons,
    error: !sheet && error,
    sheet: f && (
      <Overlay title={f.title} close={() => open(null)} t={t}>
        <form
          className="accForm paySheet"
          onSubmit={(e) => {
            e.preventDefault();
            f.run(String(new FormData(e.currentTarget).get("words")).trim());
          }}
        >
          <p className="accNote">{t(f.help)}</p>
          <label>
            {t(f.label)}
            <textarea
              name="words"
              rows={3}
              required={!f.optional}
              minLength={f.optional ? undefined : 10}
              maxLength={500}
            />
          </label>
          {error}
          <button type="submit" className="primary" disabled={busy}>
            {t(f.send)}
          </button>
        </form>
      </Overlay>
    ),
  };
}
/** The bill on the match desk, with its buttons. */
export function SelectedBill({ id, lang, t, open, changed }) {
  const { data: b, error } = useServerData(
      true,
      "fin/ap/bills/" + id,
      "",
      undefined,
      "",
      true,
    ),
    { buttons, sheet, error: wrong } = useDecisions({
      bill: b,
      lang,
      t,
      done: changed,
    });
  if (!b)
    return error ? (
      <ApiState error={error} t={t} />
    ) : (
      <p role="status">{t("Loading")}</p>
    );
  return (
    <section className="accCard paySelected" data-bill={b.invoiceNo}>
      <div className="payHead">
        <h2>
          <button type="button" className="accLink" onClick={() => open(b.id)}>
            {b.invoiceNo}
          </button>{" "}
          {b.supplier}
          <small>
            {[
              say(lang, "Invoice of {date}", {
                date: fullDate(b.invoiceDate),
              }),
              msmeWord(b, t),
              b.project,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </h2>
        <BillWord {...{ row: b, lang, t }} />
        <span className="payActions">{buttons}</span>
      </div>
      {wrong}
      <Notes {...{ b, lang, t }} />
      <MatchTable bill={b} {...{ lang, t }} />
      {sheet}
    </section>
  );
}
// What holds the bill, who was asked, and the debit note of it.
function Notes({ b, lang, t }) {
  const held = b.state === "HELD" ? holdsOf(b, lang, t) : [];
  if (!held.length && !b.question && !b.debitNote) return null;
  return (
    <div className="payNotes">
      {held.length > 0 && (
        <p className="postWhy" data-held>
          <b>{t("Held")}</b>: {held.join(" · ")}
        </p>
      )}
      {b.question && (
        <p data-question>
          <b>
            {say(lang, "Asked {name}", { name: b.question.to })}
          </b>
          : {b.question.words}
          {b.question.answer && (
            <span className="payAnswer">
              <b>{t("Answer")}</b>: {b.question.answer}
            </span>
          )}
        </p>
      )}
      {b.debitNote && (
        <p data-note>
          <b>
            {t("Debit note")} {b.debitNote.number}
          </b>{" "}
          {b.debitNote.totalPaise != null && cash(b.debitNote.totalPaise)} ·{" "}
          {b.debitNote.reason}
        </p>
      )}
    </div>
  );
}
const Facts = ({ rows, t }) => (
  <dl className="payFacts">
    {rows
      .filter(([, v]) => v != null && v !== "" && v !== false)
      .map(([k, v]) => (
        <div key={k}>
          <dt>{t(k)}</dt>
          <dd>{v}</dd>
        </div>
      ))}
  </dl>
);
export function PayableBill({ actor, id, back, go, scope, lang }) {
  const t = finText(lang),
    phone = usePhone(),
    wide = !usePhone(899),
    [version, refresh] = useState(0),
    reload = () => refresh((n) => n + 1),
    { data: b, error } = useServerData(
      true,
      "fin/ap/bills/" + id,
      "",
      undefined,
      String(version),
      true,
    ),
    own = useSend("", t),
    { buttons, sheet, error: wrong } = useDecisions({
      bill: b,
      lang,
      t,
      done: reload,
    });
  if (!b)
    return (
      <div className="accPage payPage">
        <PageHeader
          title={t("Supplier bill")}
          parent={t("Supplier bills")}
          t={t}
          glyph={<FileText />}
          back={back}
        />
        {error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )}
      </div>
    );
  const seesMoney = b.totalPaise != null,
    all = [
      ...buttons,
      b.can.submit && (
        <button
          key="submit"
          type="button"
          className="primary"
          disabled={own.busy}
          onClick={() =>
            own.send("fin/ap/bills/" + b.id + "/submit", "POST", {}, reload)
          }
        >
          {t("Send for approval")}
        </button>
      ),
      b.can.edit && (
        <button
          key="edit"
          type="button"
          onClick={() => go("/finance/payables", "All", b.id, scope, { q: "edit" })}
        >
          {t("Edit")}
        </button>
      ),
    ].filter(Boolean),
    bar = phone && all.length > 0,
    section = (title, icon, children, more = {}) => (
      <section className="accCard" {...more}>
        <DeskSection title={t(title)} icon={icon}>
          {children}
        </DeskSection>
      </section>
    );
  return (
    <div className="accPage payPage payBill" data-bill={b.invoiceNo}>
      <PageHeader
        title={phone ? t("Supplier bill") : b.invoiceNo + " · " + b.supplier}
        parent={t("Supplier bills")}
        t={t}
        glyph={<FileText />}
        back={back}
        primary={bar ? null : all.find((x) => x.props.className) || null}
        secondary={
          bar ? null : <>{all.filter((x) => !x.props.className)}</>
        }
      />
      <section className="accCard payTitle">
        <span>
          <small>
            {[b.project, t(apKinds[b.kind]), msmeWord(b, t)]
              .filter(Boolean)
              .join(" · ")}
          </small>
          <b className="payBig">
            {b.invoiceNo}
            {seesMoney && " · " + cash(b.totalPaise)}
          </b>
          <small>
            {b.supplier} · {fullDate(b.invoiceDate)} · {b.number}
          </small>
        </span>
        <BillWord {...{ row: b, lang, t }} />
      </section>
      {own.error}
      {wrong}
      <Notes {...{ b, lang, t }} />
      {b.question?.mine && <Answer {...{ b, t, done: reload }} />}
      <div className="paySplit">
        <div className="payStack">
          {seesMoney &&
            section(
              "Photo of the invoice",
              Photo,
              <RecordFiles
                actor={actor}
                projectId={b.project}
                entityType={billEntity}
                entityId={b.id}
                language={lang}
                canAttach={b.can.edit}
                addLabel={t("Add the photo or PDF")}
                key={"files" + version}
              />,
              { className: "accCard payPhoto" },
            )}
          {section(
            "Match",
            Scale,
            <>
              {wide ? (
                <MatchTable bill={b} {...{ lang, t }} />
              ) : (
                <MatchList bill={b} {...{ lang, t }} />
              )}
              {b.can.confirm &&
                b.lines
                  .filter((l) =>
                    l.match.words?.some((w) => w.key === "SERVICE_OPEN"),
                  )
                  .map((l) => (
                    <Confirm key={l.id} {...{ b, l, t, done: reload }} />
                  ))}
            </>,
          )}
        </div>
        <div className="payStack">
          {seesMoney &&
            section(
              "To pay",
              BadgePercent,
              <>
                <Facts
                  t={t}
                  rows={[
                    ["Taxable", cash(b.taxablePaise)],
                    ["CGST", b.cgstPaise > 0 && cash(b.cgstPaise)],
                    ["SGST", b.sgstPaise > 0 && cash(b.sgstPaise)],
                    ["IGST", b.igstPaise > 0 && cash(b.igstPaise)],
                    ["Rounding", b.roundingPaise !== 0 && cash(b.roundingPaise)],
                    ["Total", cash(b.totalPaise)],
                    [
                      "GST under reverse charge",
                      b.reversePaise > 0 && cash(b.reversePaise),
                    ],
                    [
                      "Debit note",
                      b.debitNote && "− " + cash(b.debitNote.totalPaise),
                    ],
                    ["TDS", "− " + cash(b.tds.tdsPaise)],
                  ]}
                />
                <p className="payNet" data-figure="net">
                  <span>{t("Net to pay")}</span>
                  <b>{cash(b.netPaise)}</b>
                </p>
                <Due {...{ b, lang, t }} />
                <Tds {...{ tds: b.tds, lang, t }} />
              </>,
            )}
          {section(
            "Details",
            FileText,
            <Facts
              t={t}
              rows={[
                ["Bill came on", fullDate(b.receivedOn)],
                [
                  "GSTIN of the supplier",
                  b.gstin
                    ? b.gstin +
                      (b.gstinStatus ? " · " + t(gstinStates[b.gstinStatus]) : "")
                    : t("Not registered"),
                ],
                ["Our GSTIN for this supply", b.ourGstin],
                [
                  "Expense head",
                  b.expenseHead && t(expenseHeads[b.expenseHead].label),
                ],
                ["Department", b.department],
                ["Entered by", b.maker],
                ["Note", b.note],
                [
                  "Approved on",
                  b.approvedOn && fullDate(b.approvedOn),
                ],
                [
                  "In the books",
                  b.journals.length > 0 &&
                    b.journals.map((j) => j.number).join(", "),
                ],
              ]}
            />,
          )}
          {b.sent &&
            section(
              "Approval",
              ClipboardCheck,
              <ApprovalProtocol
                key={"approval" + version}
                docType={b.docType}
                docId={b.id}
                language={lang}
                onChange={reload}
                quiet
              />,
            )}
        </div>
      </div>
      {bar && (
        <PhoneActionBar
          t={t}
          note={
            seesMoney ? b.invoiceNo + " · " + cash(b.netPaise) : b.invoiceNo
          }
        >
          {all}
        </PhoneActionBar>
      )}
      {sheet}
    </div>
  );
}
function Due({ b, lang, t }) {
  if (!b.dueOn) return null;
  return (
    <p className="payDue">
      <span>
        <b>{t("Due")}</b> {fullDate(b.dueOn)}
        {b.dueWord && <small>{b.dueWord}</small>}
      </span>
      {b.lateDays > 0 && (
        <Badge tone="bad">
          {say(lang, "Overdue {n} days", { n: b.lateDays, count: b.lateDays })}
        </Badge>
      )}
    </p>
  );
}
function Tds({ tds: x, lang, t }) {
  return (
    <div className="payTds">
      <b>{t("TDS")}</b>
      <small>
        {x.section
          ? [
              t(x.nature),
              say(lang, "section {section}", { section: x.section }) +
                (x.section2025
                  ? " (" +
                    say(lang, "{section} of the Act of 2025", {
                      section: x.section2025,
                    }) +
                    ")"
                  : ""),
              x.rateBp > 0 &&
                (x.rateBp / 100).toFixed(2) + " % · " + cash(x.basePaise),
              x.advancePaise > 0 &&
                say(lang, "{amount} was taxed with the advance", {
                  amount: cash(x.advancePaise),
                }),
            ]
              .filter(Boolean)
              .join(" · ")
          : ""}
      </small>
      <small>
        {x.certificateNo
          ? say(lang, "Lower deduction certificate {no}", {
              no: x.certificateNo,
            })
          : t(x.why)}
      </small>
      <small>{t("Confirm with the tax adviser.")}</small>
    </div>
  );
}
function Answer({ b, t, done }) {
  const { busy, send, error } = useSend("workflow/queries/", t);
  return (
    <form
      className="accCard accForm paySheet"
      onSubmit={(e) => {
        e.preventDefault();
        send(
          b.question.id + "/answer",
          "POST",
          {
            answer: String(new FormData(e.currentTarget).get("answer")).trim(),
          },
          done,
        );
      }}
    >
      <label>
        <span className="payAsk">
          <MessageCircleQuestion size={18} aria-hidden="true" />{" "}
          {t("Your answer")}
        </span>
        <textarea name="answer" rows={3} required maxLength={500} />
      </label>
      {error}
      <button type="submit" className="primary" disabled={busy}>
        {t("Send the answer")}
      </button>
    </form>
  );
}
function Confirm({ b, l, t, done }) {
  const { busy, send, error } = useSend("fin/ap/bills/", t);
  return (
    <form
      className="accForm paySheet payConfirm"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        send(
          b.id + "/service",
          "POST",
          {
            lineId: l.id,
            quantityMilli: Math.round(Number(f.get("quantity")) * 1000),
            note: String(f.get("note")).trim(),
          },
          done,
        );
      }}
    >
      <label>
        {t("Quantity that is done")} ({l.unit})
        <input
          name="quantity"
          type="number"
          inputMode="decimal"
          min="0"
          step="0.001"
          required
          defaultValue={l.quantityMilli / 1000}
        />
      </label>
      <label>
        {t("Note")}
        <input name="note" maxLength={500} />
      </label>
      {error}
      <button type="submit" className="primary" disabled={busy}>
        {t("Confirm the service")}
      </button>
    </form>
  );
}
