// The receipt of a client from its payment advice (ERP-168). The certificate stands beside
// the advice, head by head. What neither the money nor the advice explains stays short.
import { useState } from "react";
import { fullDate } from "../../../../shared/longDate";
import { useServerData } from "../../../platform/shell/useNavigation";
import { Overlay } from "../../../platform/shell/ShellParts";
import { money } from "../../bill/bookParts";
import { Wait } from "../../bill/certParts";
import { uploadPaper } from "../../bill/raParts";
import { EntryForm, FilePick } from "../../qa/testParts";
import { Facts } from "../../site/deskParts";
const paiseOf = (rupees) => Math.round(Number(rupees || 0) * 100);
export function ReceiptEntry({ actor, scope, close, done, t }) {
  const { data: d, error } = useServerData(true, "fin/ar/receipts/form", "", { scope }, "", true);
  if (!d?.projects.length)
    return (
      <Overlay title={t("Enter a receipt")} close={close} t={t}>
        {d ? <p className="siteNote">{t("Every certified bill is paid in full")}</p> : <Wait error={error} t={t} />}
      </Overlay>
    );
  return <Form {...{ actor, close, d, done, t }} />;
}
function Form({ actor, close, d, done, t }) {
  const bills = d.projects.flatMap((p) => p.bills.map((b) => ({ ...b, project: p }))),
    [id, choose] = useState(bills[0].id),
    [amount, typed] = useState(""),
    [advice, say] = useState(/** @type {Record<string,string>} */ ({})),
    [files, change] = useState([]),
    bill = bills.find((b) => b.id === id),
    p = bill.project,
    cuts = bill.heads.filter((h) => h.cut),
    // The server works the same out again. This is what the person sees while typing.
    more = cuts.reduce((n, h) => n + Math.max(0, paiseOf(advice[h.key]) + h.paise - h.explainedPaise), 0) + paiseOf(advice.OTHER),
    left = bill.openPaise - paiseOf(amount) - more;
  return (
    <EntryForm
      title={t("Enter a receipt")}
      press="Send for approval"
      wide
      {...{ close, done, t }}
      save={async (v, send) =>
        send("fin/ar/receipts", {
          projectId: p.projectId,
          receivedOn: v.on,
          amountPaise: paiseOf(amount),
          bankRef: v.bankRef,
          bankAccountId: v.account,
          note: v.note || undefined,
          adviceFileId: await uploadPaper(actor, files, p.projectId),
          bills: [
            {
              billId: id,
              amountPaise: paiseOf(amount),
              heads: [...cuts.map((h) => ({ key: h.key, advicePaise: advice[h.key] })), { key: "OTHER", advicePaise: advice.OTHER, words: v.other }].filter((h) => h.advicePaise).map((h) => ({ ...h, advicePaise: paiseOf(h.advicePaise) })),
            },
          ],
        })
      }
    >
      <label>
        {t("The bill that is paid")}
        <select
          value={id}
          onChange={(e) => {
            choose(e.target.value);
            say({});
          }}
        >
          {bills.map((b) => (
            <option key={b.id} value={b.id}>
              {b.reference} · {money(b.openPaise)}
            </option>
          ))}
        </select>
      </label>
      <Facts
        rows={[
          [t("Client"), p.client],
          [t("Net certified"), money(bill.netPaise)],
          [t("Received"), bill.receivedPaise ? money(bill.receivedPaise) : null],
          [t("Due"), fullDate(bill.dueOn)],
        ]}
      />
      <div className="sitePair">
        <label>
          {t("Money that came for this bill")} (₹)
          <input name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" max={bill.openPaise / 100} value={amount} onChange={(e) => typed(e.target.value)} required />
        </label>
        <label>
          {t("Received on")}
          <input name="on" type="date" max={d.today} required />
        </label>
      </div>
      <div className="sitePair">
        <label>
          {t("Bank reference (UTR)")}
          <input name="bankRef" maxLength={60} required />
        </label>
        <label>
          {t("Came to our account")}
          <select key={p.projectId} name="account">
            {p.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <FilePick {...{ actor, files, change, t }} projectId={p.projectId} label="Payment advice" many={false} />
      {files.length > 0 && (
        <fieldset className="arAdvice">
          <legend>{t("On the advice")}</legend>
          <p className="siteNote">{t("Enter the figures of the advice. Leave a line empty when the advice does not name it.")}</p>
          {cuts.map((h) => (
            <label key={h.key}>
              <span>
                {t(h.label)}
                <small>
                  {t("On the certificate")} {money(-h.paise)}
                </small>
              </span>
              <input type="number" inputMode="decimal" min="0" step="0.01" aria-label={t(h.label) + " (₹)"} value={advice[h.key] ?? ""} onChange={(e) => say({ ...advice, [h.key]: e.target.value })} />
            </label>
          ))}
          <label>
            <span>{t("Another deduction of the advice")}</span>
            <input type="number" inputMode="decimal" min="0" step="0.01" aria-label={t("Another deduction of the advice") + " (₹)"} value={advice.OTHER ?? ""} onChange={(e) => say({ ...advice, OTHER: e.target.value })} />
          </label>
          {paiseOf(advice.OTHER) > 0 && (
            <label>
              <span>{t("What the advice names")}</span>
              <input name="other" maxLength={60} required />
            </label>
          )}
        </fieldset>
      )}
      <div data-left={left}>
        <Facts
          rows={[
            [t("Explained by the advice"), more ? money(more) : null],
            [t(left < 0 ? "More than the bill has open" : "Stays short"), money(Math.abs(left))],
          ]}
        />
      </div>
      <label>
        {t("Note")}
        <input name="note" maxLength={500} />
      </label>
      <p className="siteNote">{t("The Accounts Manager approves it, then it is in the books.")}</p>
    </EntryForm>
  );
}
