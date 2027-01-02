// The GST tax invoices to the client and the credit and debit notes on them (ERP-139). The
// server fills every figure from the bill and its certificate; here it is sent, read and
// printed. The Accounts Manager approves, and only then the paper has a number.
import { useEffect, useState } from "react";
import { BadgeCheck, FileMinus, FilePlus2, FileText, Landmark, Printer, ReceiptIndianRupee } from "lucide-react";
import { billsPath } from "../../../shared/bill";
import { certsPath } from "../../../shared/billCert";
import { docKinds, invoicesPath, invoiceStates, irnStates, noProvider, noteReasons, receivableStates } from "../../../shared/billInvoice";
import { invoiceMoments } from "../../../shared/billOptions";
import { fullDate } from "../../../shared/longDate";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm, useSend } from "../qa/testParts";
import { Facts } from "../site/deskParts";
import { money } from "./bookParts";
import { day, Wait } from "./certParts";
import { percent, PhoneLine, Register } from "./deductionParts";
import { invoiceText } from "./invoiceWords";
import { Tiles } from "./raParts";
const State = ({ x, t }) => (
  <span className="siteState" data-state={x.state} data-tone={{ APPROVED: "good", RETURNED: "bad", SUBMITTED: "warn", DRAFT: "warn" }[x.state]}>
    {t(invoiceStates[x.state])}
  </span>
);
// The IRN in one word, and what stands in its way.
const irnWord = (x, provider, t) => t(irnStates[x.irnState]) + (x.irnState === "PENDING" && !provider ? " · " + t(noProvider) : "");
const nameOf = (x, t) => x.reference ?? t(docKinds[x.kind]);
export default function TaxInvoices({ actor, go, route, scope }) {
  const t = invoiceText(actor.language),
    project = scope && scope !== "all" ? scope : "";
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id]);
  return (
    <div className="sitePage bookPage cbPage certPage">
      {route.id ? <One key={route.id} {...{ actor, go, t }} id={route.id} scope={scope} /> : <List key={project} {...{ go, project, scope, t }} />}
    </div>
  );
}
function List({ go, project, scope, t }) {
  const [page, turn] = useState(1),
    [version, bump] = useState(0),
    { busy, run, error: refused } = useSend(t),
    { data: d, error } = useServerData(true, "bill/tax-invoices", "", { projectId: project || "all", ...(page > 1 && { page }) }, String(version), true),
    open = (x) => go(invoicesPath, "All", x.id, x.projectId);
  return (
    <>
      <PageHeader title={t("Tax invoices")} parent={t("Client billing")} glyph={<ReceiptIndianRupee />} t={t} back={() => go(billsPath, "All", "", scope)} />
      <div className="siteScroll siteList" data-invoices={d?.total ?? ""}>
        {!d ? (
          <Wait error={error} t={t} />
        ) : (
          <>
            {d.due.length > 0 && (
              <section className="siteCard" data-due={d.due.length}>
                <DeskSection title={t("Bills without an invoice")} icon={FilePlus2} count={d.due.length}>
                  {refused}
                  <ul className="bookDays">
                    {d.due.map((b) => (
                      <li key={b.id} data-due-bill={b.reference}>
                        <span>
                          <b>{b.reference}</b>
                          <small>{day(b.on)}</small>
                          <button type="button" className="siteView" disabled={busy} onClick={() => run((send) => send("bill/tax-invoices", { billId: b.id }), (x) => (x?.id ? open(x) : bump((n) => n + 1)))}>
                            {t("Make the draft")}
                          </button>
                        </span>
                        <span className="bookFigure">
                          <b>{money(b.amountPaise)}</b>
                        </span>
                      </li>
                    ))}
                  </ul>
                </DeskSection>
              </section>
            )}
            <section className="siteCard">
              <Papers rows={d.rows} open={open} provider={d.provider} t={t} />
              {d.total > d.size && (
                <div className="siteActs">
                  <button type="button" disabled={page === 1} onClick={() => turn(page - 1)}>
                    {t("Previous")}
                  </button>
                  <button type="button" disabled={page * d.size >= d.total} onClick={() => turn(page + 1)}>
                    {t("Next")}
                  </button>
                </div>
              )}
            </section>
            <section className="siteCard">
              <DeskSection title={t("How it is set")} icon={Landmark}>
                <Facts rows={d.projects.map((p) => [p.projectName, t(invoiceMoments[p.madeOn]) + " · " + t(p.eInvoice ? (d.provider ? "E-invoice on" : noProvider) : irnStates.NOT_NEEDED)])} />
                <p className="siteNote">{t("The day of supply, the rates and the e-invoice: confirm with the tax adviser.")}</p>
              </DeskSection>
            </section>
          </>
        )}
      </div>
    </>
  );
}
// Invoices and notes in one register. A note names its invoice.
const Papers = ({ rows, open, provider, t }) => (
  <Register
    name="invoices"
    empty="No tax invoice yet"
    rows={rows}
    keyOf={(x) => x.reference ?? x.id}
    columns={[
      [
        "Number",
        (x) => (
          <>
            <button type="button" className="rfiOpen" onClick={() => open(x)}>
              {nameOf(x, t)}
            </button>
            <small>{[x.on ? fullDate(x.on) : t("No number before the approval"), x.kind !== "INVOICE" && x.reference && t(docKinds[x.kind])].filter(Boolean).join(" · ")}</small>
          </>
        ),
      ],
      [
        "Bill",
        (x) => (
          <>
            {x.bill}
            {x.invoiceNo && (
              <small>
                {t("Against")} {x.invoiceNo}
              </small>
            )}
          </>
        ),
      ],
      ["Taxable value", (x) => money(x.taxablePaise), true],
      ["GST", (x) => money(x.gstPaise), true],
      ["Total", (x) => <b>{money(x.totalPaise)}</b>, true],
      [
        "State",
        (x) => (
          <>
            <State x={x} t={t} />
            <small>{[irnWord(x, provider, t), x.kind === "INVOICE" && t(receivableStates[x.money])].filter(Boolean).join(" · ")}</small>
          </>
        ),
      ],
    ]}
    phoneRow={(x) => (
      <PhoneLine
        title={
          <button type="button" className="siteView" onClick={() => open(x)}>
            {nameOf(x, t)}
          </button>
        }
        small={[
          [x.bill, x.on ? fullDate(x.on) : null].filter(Boolean).join(" · "),
          x.invoiceNo && t(docKinds[x.kind]) + " · " + t("Against") + " " + x.invoiceNo,
          t("Taxable value") + " " + money(x.taxablePaise) + " · " + t("GST") + " " + money(x.gstPaise),
          [irnWord(x, provider, t), x.kind === "INVOICE" && t(receivableStates[x.money])].filter(Boolean).join(" · "),
        ]}
        amount={money(x.totalPaise)}
        state={<State x={x} t={t} />}
      />
    )}
    t={t}
  />
);
function One({ actor, go, id, scope, t }) {
  const phone = usePhone(),
    [version, bump] = useState(0),
    [form, open] = useState(""),
    { busy, run, error: refused } = useSend(t),
    { data: d, error } = useServerData(true, "bill/tax-invoices/" + id, "", undefined, String(version), true),
    refresh = () => bump((n) => n + 1),
    done = () => (open(""), refresh()),
    head = (
      <PageHeader title={d ? nameOf(d, t) : t("Tax invoice")} parent={t("Tax invoices")} glyph={<ReceiptIndianRupee />} t={t} back={() => go(invoicesPath, "All", "", scope)} />
    );
  if (!d)
    return (
      <>
        {head}
        <Wait error={error} t={t} />
      </>
    );
  const buttons = [
      d.can.submit && (
        <button key="submit" type="button" className="primary" disabled={busy || d.missing.length > 0} onClick={() => run((send) => send(`bill/tax-invoices/${id}/submit`, {}), refresh)}>
          {t("Send for approval")}
        </button>
      ),
      d.can.irn && (
        <button key="irn" type="button" className="primary" disabled={busy} onClick={() => run((send) => send(`bill/tax-invoices/${id}/irn`, {}), refresh)}>
          {t("Get the IRN")}
        </button>
      ),
      d.can.print && (
        <button key="print" type="button" className={d.can.irn ? undefined : "primary"} onClick={() => open("print")}>
          <Printer size={16} aria-hidden="true" />
          {t("Print")}
        </button>
      ),
      d.can.note && (
        <button key="note" type="button" onClick={() => open("note")}>
          {t("Note for the new rate")}
        </button>
      ),
      d.can.drop && (
        <button key="drop" type="button" onClick={() => open("drop")}>
          {t("Drop the draft")}
        </button>
      ),
    ].filter(Boolean),
    half = percent(d.gstBp / 2),
    invoice = d.kind === "INVOICE";
  return (
    <>
      {head}
      <div className="siteScroll siteList" data-invoice={d.reference ?? ""} data-state={d.state} data-kind={d.kind}>
        <section className="siteCard">
          <DeskSection title={t(docKinds[d.kind])} icon={invoice ? FileText : FileMinus} summary={d.formatNo}>
            <div className="siteHead">
              <h3>
                {d.parties.to.name}
                <small>{d.on ? fullDate(d.on) : t("No number before the approval")}</small>
              </h3>
              <State x={d} t={t} />
            </div>
            {d.missing.length > 0 && (
              <p className="siteWarn" role="note" data-missing={d.missing.length}>
                {t("Missing for a tax invoice")}: {d.missing.map((m) => t(m)).join(", ")}
              </p>
            )}
            {d.sentBack && (
              <p className="siteWarn" role="note">
                {t("Sent back")}: {d.sentBack}
              </p>
            )}
            <Facts
              rows={[
                [t("Reason"), d.reason && [t(noteReasons[d.reason]), d.words].filter(Boolean).join(" · ")],
                [t("Our GSTIN"), d.parties.from.gstin],
                [t("GSTIN of the client"), d.parties.to.gstin],
                [t("Place of supply"), d.parties.placeState],
                [t("SAC and description"), [d.sac, d.description].filter(Boolean).join(" · ")],
                [t("IRN"), d.irn ?? irnWord(d, d.provider, t)],
                [t("Money of the bill"), t(receivableStates[d.money])],
                [t("GST TDS of the client"), d.gstTdsPaise + d.gstTdsPaid > 0 ? money(d.gstTdsPaise + d.gstTdsPaid) : null],
              ]}
            />
            {refused}
            <div className="siteButtons">
              {d.billLink && (
                <button type="button" className="siteView" onClick={() => go(billsPath, "All", d.billId, d.projectId)}>
                  {t("Open the bill")}
                </button>
              )}
              {!invoice && (
                <button type="button" className="siteView" onClick={() => go(invoicesPath, "All", d.invoiceId, d.projectId)}>
                  {t("Open the invoice")} {d.invoiceNo}
                </button>
              )}
              {phone ? buttons.slice(2) : buttons}
            </div>
          </DeskSection>
        </section>
        <Tiles
          list={[
            [t("Taxable value"), money(d.taxablePaise)],
            ...(d.inter
              ? [["IGST " + percent(d.gstBp), money(d.igstPaise)]]
              : [
                  ["CGST " + half, money(d.cgstPaise)],
                  ["SGST " + half, money(d.sgstPaise)],
                ]),
            [t("Total"), money(d.totalPaise)],
          ]}
        />
        <section className="siteCard" data-from={d.certificate?.reference ?? d.bill}>
          <DeskSection title={t("Where the figures come from")} icon={BadgeCheck}>
            <Facts
              rows={[
                [t("Bill"), d.bill],
                [t("Certification"), d.certificate && d.certificate.reference + " · " + fullDate(d.certificate.on)],
                [t("Certified"), d.certificate && money(d.certificate.certifiedPaise)],
                [t("Invoice with its notes"), d.notes.length > 0 ? money(d.after.totalPaise) : null],
              ]}
            />
            {d.certificate && (
              <div className="siteButtons">
                <button type="button" className="siteView" onClick={() => go(certsPath, "All", d.certificate.id, d.projectId)}>
                  {t("Open the certificate")}
                </button>
              </div>
            )}
          </DeskSection>
        </section>
        {invoice && d.notes.length > 0 && (
          <section className="siteCard">
            <DeskSection title={t("Credit and debit notes")} icon={FileMinus} count={d.notes.length}>
              <Papers rows={d.notes} open={(x) => go(invoicesPath, "All", x.id, x.projectId)} provider={d.provider} t={t} />
            </DeskSection>
          </section>
        )}
        {!["DRAFT", "CANCELLED"].includes(d.state) && d.source === "ERP" && (
          <section className="siteCard cbFlow">
            <DeskSection title={t("Approval")} icon={BadgeCheck}>
              <ApprovalProtocol key={version} docType={d.docType} docId={d.id} language={actor.language} onChange={refresh} summary={d.bill + " · " + money(d.totalPaise)} />
            </DeskSection>
          </section>
        )}
      </div>
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons.slice(0, 2)}</PhoneActionBar>}
      {form === "print" && <PrintSheet path={`bill/tax-invoices/${id}/print`} fileName={d.reference.replaceAll("/", "-") + ".pdf"} language={actor.language} close={() => open("")} t={t} />}
      {form === "note" && (
        <EntryForm
          title={t("Note for the new rate") + " · " + d.reference}
          press="Make the draft"
          close={() => open("")}
          {...{ done, t }}
          save={async (v, send) => {
            const made = await send("bill/tax-invoices", { invoiceId: id, reason: "RATE", words: v.words });
            go(invoicesPath, "All", made.id, made.projectId);
          }}
        >
          <p className="siteNote">
            {t("Rate of this invoice")} {percent(d.gstBp)} · {t("Rate of the contract now")} {percent(d.rateNow)}. {t("The server works out the tax.")}
          </p>
          <label>
            {t("Why, as on the order or the notification")}
            <textarea name="words" rows={3} maxLength={500} required />
          </label>
        </EntryForm>
      )}
      {form === "drop" && (
        <EntryForm title={t("Drop the draft")} press="Drop the draft" close={() => open("")} {...{ done, t }} save={(v, send) => send(`bill/tax-invoices/${id}/drop`, { reason: v.reason })}>
          <label>
            {t("Reason")}
            <textarea name="reason" rows={3} maxLength={500} required />
          </label>
        </EntryForm>
      )}
    </>
  );
}
