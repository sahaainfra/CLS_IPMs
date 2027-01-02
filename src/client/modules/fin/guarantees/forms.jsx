// The forms of Guarantees and EMD (ERP-171). Each asks for what stands on a paper, and the
// copy of that paper goes with it. What a module knows already is not asked again.
import { useState } from "react";
import { directions, forms, isDeposit, kinds, letterKinds, moneyKinds } from "../../../../shared/finGuarantees";
import { fullDate } from "../../../../shared/longDate";
import { useServerData } from "../../../platform/shell/useNavigation";
import { uploadPaper } from "../../bill/raParts";
import { EntryForm, FilePick } from "../../qa/testParts";
import { money } from "./parts";
const paise = (v) => (v ? Math.round(Number(v) * 100) : undefined),
  plain = (n) => (n ? String(n / 100) : "");
const Field = ({ label, t, ...more }) => (
  <label>
    {t(label)}
    <input maxLength={more.type ? undefined : 160} {...more} />
  </label>
);
const Day = (props) => <Field type="date" {...props} />;
/** @param {any} props */
const Amount = ({ label = "Amount (₹)", ...more }) => <Field t={more.t} label={label} type="number" inputMode="decimal" min="0.01" step="0.01" required {...more} />;
const Pick = ({ label, t, options, ...more }) => (
  <label>
    {t(label)}
    <select required {...more}>
      <option value="">{t("Choose")}</option>
      {options.map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  </label>
);
const Note = ({ t, label = "Note", ...more }) => (
  <label>
    {t(label)}
    <textarea rows={2} maxLength={300} {...more} />
  </label>
);
const said = (map, t) => Object.entries(map).map(([k, v]) => [k, t(v)]);
/** The fields of our bank account and the reference, for money that moved. */
const Bank = ({ accounts, old = null, t }) => (
  <>
    <Pick label="Our bank account" name="bankAccountId" options={accounts.map((a) => [a.id, a.name])} defaultValue={old?.bankAccountId ?? ""} t={t} />
    <Field label="Bank reference (UTR)" name="bankRef" required maxLength={60} defaultValue={old?.bankRef ?? ""} t={t} />
  </>
);
const useChoices = () => useServerData(true, "fin/guarantees/choices");
// ---------- a new guarantee ----------
const holders = { CLIENT: "Our client", SUBCONTRACTOR: "A subcontractor", OTHER: "Another party" };
export function GuaranteeForm({ actor, project, close, done, t }) {
  const { data: c, error } = useChoices(),
    [f, put] = useState({ direction: "GIVEN", holder: "OTHER", place: project, kind: "SECURITY", form: "GUARANTEE", known: false }),
    [files, change] = useState([]),
    set = (more) => put((x) => ({ ...x, ...more }));
  if (!c) return error ? <EntryForm title={t("Enter a guarantee")} {...{ close, done, t }} save={() => {}}><p role="alert">{t(error.message ?? error)}</p></EntryForm> : null;
  const p = c.projects.find((x) => x.code === f.place),
    allowed = { CLIENT: f.direction === "GIVEN" && !!p?.client, SUBCONTRACTOR: f.direction === "RECEIVED" && p?.orders.length > 0, OTHER: true },
    holder = allowed[f.holder] ? f.holder : "OTHER",
    // Client billing and Subcontracts know which kinds they keep.
    offered = { CLIENT: ["PERFORMANCE", "ADVANCE", "RETENTION", "SECURITY"], SUBCONTRACTOR: ["ADVANCE", "RETENTION", "SECURITY"], OTHER: Object.keys(kinds) }[holder],
    kind = offered.includes(f.kind) ? f.kind : offered[0],
    form = kind === "LC" ? "LC" : kind === "EMD" && f.direction === "GIVEN" ? (f.form === "LC" ? "GUARANTEE" : f.form) : "GUARANTEE",
    deposit = isDeposit(form),
    own = holder === "OTHER";
  return (
    <EntryForm
      title={t("Enter a guarantee")}
      press={deposit ? "Send for approval" : "Save"}
      {...{ close, done, t }}
      save={async (v, send) => {
        const partner = f.known ? v.partyCode : undefined,
          { id } = await send("fin/guarantees", {
            holder,
            direction: f.direction,
            kind,
            form,
            projectId: f.place || undefined,
            workOrderId: v.workOrderId,
            partyCode: partner,
            party: partner ? undefined : v.party,
            about: v.about,
            nitNo: v.nitNo,
            bank: v.bank || undefined,
            branch: v.branch || undefined,
            number: v.number,
            amountPaise: paise(v.amount),
            coverPaise: paise(v.cover),
            issuedOn: v.issuedOn || undefined,
            validTo: v.validTo || undefined,
            claimUntil: v.claimUntil || undefined,
            neededUntil: v.neededUntil || undefined,
            bankAccountId: v.bankAccountId,
            bankRef: v.bankRef,
            fileId: await uploadPaper(actor, files, f.place || c.projects[0].code),
          });
        return { open: id };
      }}
    >
      <Pick label="Who gave it" options={said(directions, t)} value={f.direction} onChange={(e) => set({ direction: e.target.value, holder: "OTHER" })} t={t} />
      <label>
        {t("Project")}
        <select value={f.place} onChange={(e) => set({ place: e.target.value, holder: "OTHER" })}>
          <option value="">{t("Head office")}</option>
          {c.projects.map((x) => (
            <option key={x.code} value={x.code}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      <Pick label={f.direction === "GIVEN" ? "Who holds it" : "Who gave it to us"} options={Object.entries(holders).filter(([k]) => allowed[k]).map(([k, v]) => [k, k === "CLIENT" ? p.client : t(v)])} value={holder} onChange={(e) => set({ holder: e.target.value })} t={t} />
      {holder === "SUBCONTRACTOR" && <Pick label="Work order" name="workOrderId" options={p.orders.map((o) => [o.id, o.name])} defaultValue="" t={t} />}
      <Pick label="What it is for" options={offered.map((k) => [k, t(kinds[k])])} value={kind} onChange={(e) => set({ kind: e.target.value })} t={t} />
      {own && kind === "EMD" && f.direction === "GIVEN" && (
        <>
          <Pick label="Form" options={said(Object.fromEntries(Object.entries(forms).filter(([k]) => k !== "LC")), t)} value={form} onChange={(e) => set({ form: e.target.value })} t={t} />
          <p className="siteNote">{t("The earnest money of a bid in Tenders is entered there and comes here by itself.")}</p>
          <Field label="Number of the NIT" name="nitNo" t={t} />
        </>
      )}
      {own && (
        <>
          <label className="guaTick">
            <input type="checkbox" checked={f.known} onChange={(e) => set({ known: e.target.checked })} />
            {t("The party is in the partner master")}
          </label>
          {f.known ? <Pick label="Party" name="partyCode" options={c.partners.map((x) => [x.code, x.name + " · " + x.code])} defaultValue="" t={t} /> : <Field label="Party" name="party" required t={t} />}
          <Field label="Contract, order or bid" name="about" required t={t} />
        </>
      )}
      {!deposit && <Field label="Bank" name="bank" required t={t} />}
      {own && !deposit && <Field label="Branch" name="branch" t={t} />}
      <Field label={deposit ? "Number of the payment" : "Number of the guarantee"} name="number" required maxLength={60} t={t} />
      <Amount name="amount" t={t} />
      {holder !== "SUBCONTRACTOR" && <Day label={deposit ? "Paid on" : "Issued on"} name="issuedOn" required t={t} />}
      {!deposit && <Day label="Expiry" name="validTo" required t={t} />}
      {holder !== "SUBCONTRACTOR" && !deposit && <Day label="Claims until" name="claimUntil" t={t} />}
      {own && !deposit && (
        <>
          <Day label="Needed until" name="neededUntil" t={t} />
          <Amount label="Amount that it has to cover (₹)" name="cover" required={false} t={t} />
        </>
      )}
      {deposit && <Bank accounts={c.accounts} t={t} />}
      <FilePick {...{ actor, files, change, t }} projectId={f.place || c.projects[0].code} label="Scanned copy" many={false} />
    </EntryForm>
  );
}
export function LimitForm({ actor, close, done, t }) {
  const [files, change] = useState([]),
    { data } = useServerData(true, "fin/guarantees/limits"),
    place = data?.filedUnder;
  return (
    <EntryForm
      title={t("Limit of a bank")}
      press="Save"
      {...{ close, done, t }}
      save={async (v, send) => {
        await send("fin/guarantees/limits", {
          bank: v.bank,
          names: v.names.split(",").map((x) => x.trim()).filter(Boolean),
          limitPaise: paise(v.limit),
          from: v.from,
          sanction: v.sanction,
          fileId: place ? await uploadPaper(actor, files, place) : undefined,
        });
      }}
    >
      <Field label="Bank" name="bank" required list="guaBanks" t={t} />
      <datalist id="guaBanks">{[...new Set(data?.history.map((h) => h.bank))].map((b) => <option key={b} value={b} />)}</datalist>
      <Field label="Other names of the bank on our guarantees" name="names" placeholder={t("With a comma between them")} t={t} />
      <Amount label="Non-fund limit (₹)" name="limit" t={t} />
      <Day label="Counts from" name="from" required t={t} />
      <Field label="Number of the sanction letter" name="sanction" required t={t} />
      {place && <FilePick {...{ actor, files, change, t }} projectId={place} label="Sanction letter" many={false} />}
      {data?.history.length > 0 && (
        <ul className="guaPast">
          {data.history.map((h) => (
            <li key={h.id}>
              {h.bank} · {money(h.limitPaise)} · {fullDate(h.from)} · {h.sanction}
            </li>
          ))}
        </ul>
      )}
    </EntryForm>
  );
}
// ---------- a letter ----------
export function LetterForm({ x, kind, old = null, close, done, t }) {
  return (
    <EntryForm
      title={t(letterKinds[kind]) + " · " + x.number}
      press="Save the draft"
      {...{ close, done, t }}
      save={(v, send) => {
        const body = { until: v.until || undefined, note: v.note || undefined };
        return old ? send("fin/guarantee-letters/" + old.id, { ...body, version: old.version }, { method: "PUT" }) : send(`fin/guarantees/${x.id}/letters`, { ...body, kind });
      }}
    >
      <p className="siteNote">{t("The ERP writes the letter and sends nothing. After its approval you send it and record the day.")}</p>
      {kind === "EXTEND" && <Day label="Extend it to" name="until" required={!x.neededUntil && x.source !== "PROJ" && !!x.source} defaultValue={old?.until ?? x.neededUntil ?? ""} t={t} />}
      <Note label="A sentence of your own for the letter" name="note" defaultValue={old?.note ?? ""} t={t} />
    </EntryForm>
  );
}
export const SentForm = ({ l, today, close, done, t }) => (
  <EntryForm title={t("Record that it was sent") + " · " + l.reference} press="Save" {...{ close, done, t }} save={(v, send) => send(`fin/guarantee-letters/${l.id}/sent`, v)}>
    <Day label="Sent on" name="on" required max={today} defaultValue={today} t={t} />
    <Field label="Number of our letter" name="letterNo" required maxLength={80} t={t} />
  </EntryForm>
);
export function AnswerForm({ actor, x, l, today, close, done, t }) {
  const [files, change] = useState([]);
  return (
    <EntryForm
      title={t("Record the answer") + " · " + l.reference}
      press="Save"
      {...{ close, done, t }}
      save={async (v, send) => send(`fin/guarantee-letters/${l.id}/answer`, { ...v, claimUntil: v.claimUntil || undefined, fileId: await uploadPaper(actor, files, x.filedUnder) })}
    >
      <Day label="Day of the answer" name="on" required min={l.sentOn} max={today} defaultValue={today} t={t} />
      <Field label="Number of the letter" name="letterNo" required maxLength={80} t={t} />
      {l.kind === "EXTEND" && (
        <>
          <Day label="Expiry" name="validTo" required defaultValue={l.until} t={t} />
          {x.source === "OWN" && <Day label="Claims until" name="claimUntil" t={t} />}
        </>
      )}
      <FilePick {...{ actor, files, change, t }} projectId={x.filedUnder} label="Paper of the bank or the party" many={false} />
    </EntryForm>
  );
}
// ---------- money ----------
export function MoneyForm({ actor, x, kind, old = null, charge = null, today, close, done, t }) {
  const { data: c } = useChoices(),
    [files, change] = useState([]),
    from = charge ?? old;
  if (!c) return null;
  return (
    <EntryForm
      title={t(moneyKinds[kind].label) + " · " + x.number}
      press="Send for approval"
      {...{ close, done, t }}
      save={async (v, send) => {
        const body = {
          kind,
          chargeId: charge?.id,
          amountPaise: paise(v.amount) ?? from?.amountPaise,
          on: v.on ?? from?.on,
          bankAccountId: v.bankAccountId,
          bankRef: v.bankRef,
          firstDay: v.firstDay || undefined,
          lastDay: v.lastDay || undefined,
          rateBp: v.rate ? Math.round(Number(v.rate) * 100) : undefined,
          note: v.note || undefined,
          fileId: await uploadPaper(actor, files, x.filedUnder),
        };
        return old ? send("fin/guarantee-money/" + old.id, { ...body, version: old.version }, { method: "PUT" }) : send(`fin/guarantees/${x.id}/money`, body);
      }}
    >
      {charge ? (
        <p className="siteNote">{[t("Entered by Client billing"), money(charge.amountPaise), fullDate(charge.on), charge.bankRef].join(" · ")}</p>
      ) : (
        <>
          <Amount name="amount" defaultValue={plain(old?.amountPaise ?? (kind.startsWith("EMD_") ? x.emdLeftPaise : kind === "MARGIN_BACK" ? x.marginPaise : 0))} t={t} />
          <Day label="Day" name="on" required max={today} defaultValue={old?.on ?? today} t={t} />
        </>
      )}
      {moneyKinds[kind].side &&
        (charge ? <Pick label="Our bank account" name="bankAccountId" options={c.accounts.map((a) => [a.id, a.name])} defaultValue="" t={t} /> : <Bank accounts={c.accounts} old={old} t={t} />)}
      {kind === "COMMISSION" && (
        <>
          <Day label="Commission from" name="firstDay" required defaultValue={old?.firstDay ?? x.issuedOn ?? ""} t={t} />
          <Day label="Commission until" name="lastDay" required defaultValue={old?.lastDay ?? x.claimUntil ?? x.validTo ?? ""} t={t} />
          <Field label="Rate for a year (%)" name="rate" type="number" inputMode="decimal" min="0.01" max="100" step="0.01" defaultValue={plain(old?.rateBp)} t={t} />
          <p className="siteNote">{t("The commission stands as paid in advance. The accruals of each month take its days.")}</p>
        </>
      )}
      <Note name="note" defaultValue={old?.note ?? ""} t={t} />
      <FilePick {...{ actor, files, change, t }} projectId={x.filedUnder} label={moneyKinds[kind].side ? "Advice of the bank" : "Letter of the client"} many={false} />
    </EntryForm>
  );
}
// ---------- what happened ----------
const actForms = {
  over: { title: "Its purpose is over", reason: "Why it is not needed any more" },
  claim: { title: "Claim lodged", reason: "Reason of the claim", file: "Letter of the claim" },
  "claim-end": { title: "Claim closed", reason: "How it ended" },
  copy: { title: "Attach the copy", file: "Scanned copy" },
};
export function ActForm({ actor, x, act, today, close, done, t }) {
  const [files, change] = useState([]),
    f = actForms[act];
  return (
    <EntryForm
      title={t(f.title) + " · " + x.number}
      press="Save"
      {...{ close, done, t }}
      save={async (v, send) =>
        send(`fin/guarantees/${x.id}/${act}`, { version: x.version, on: v.on, reason: v.reason, amountPaise: paise(v.amount), fileId: f.file ? await uploadPaper(actor, files, x.filedUnder) : undefined })
      }
    >
      {act !== "copy" && <Day label="Day" name="on" required max={today} defaultValue={today} t={t} />}
      {act === "claim" && <Amount name="amount" defaultValue={plain(x.amountPaise)} t={t} />}
      {f.reason && <Note label={f.reason} name="reason" required t={t} />}
      {f.file && <FilePick {...{ actor, files, change, t }} projectId={x.filedUnder} label={f.file} many={false} />}
    </EntryForm>
  );
}
