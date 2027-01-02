// The small forms of the guarantees page (ERP-140). Every figure that the contract or the
// ledger knows is filled in by the server; a person enters what stands on a paper.
import { useState } from "react";
import { guaranteeKinds, isRelease, releaseParts, requestKinds } from "../../../shared/billGuarantees";
import { fullDate } from "../../../shared/longDate";
import { EntryForm, FilePick } from "../qa/testParts";
import { money } from "./bookParts";
import { uploadPaper } from "./raParts";
const paiseOf = (rupees) => Math.round(Number(rupees) * 100),
  plain = (paise) => (paise ? String(paise / 100) : "");
const Day = ({ label, t, ...more }) => (
  <label>
    {t(label)}
    <input type="date" {...more} />
  </label>
);
const Text = ({ label, t, ...more }) => (
  <label>
    {t(label)}
    <input {...more} />
  </label>
);
const Amount = ({ label = "Amount", t, ...more }) => (
  <label>
    {t(label)} (₹)
    <input type="number" inputMode="decimal" min="0.01" step="0.01" required {...more} />
  </label>
);
const Note = ({ value = "", t }) => (
  <label>
    {t("A sentence of your own for the letter")}
    <textarea name="note" rows={2} maxLength={500} defaultValue={value ?? ""} />
  </label>
);
// The draft of an extension, a reduction or a return; `r` is there when it is changed.
export function LetterForm({ ask, x, r, close, done, t }) {
  return (
    <EntryForm
      title={t(requestKinds[ask]) + " · " + x.number}
      press="Save the draft"
      {...{ close, done, t }}
      save={(v, send) =>
        r
          ? send("bill/guarantee-requests/" + r.id, { version: r.version, until: v.until || undefined, note: v.note })
          : send(`bill/guarantees/${x.id}/request`, { kind: ask, until: v.until || undefined, note: v.note })
      }
    >
      <p className="siteNote">{t("The ERP writes the letter. Nothing is sent from here: the Project Manager approves it, and it goes out on paper or by mail.")}</p>
      {ask === "RENEW" && <Day label="Extend it to" name="until" defaultValue={r?.until ?? x.until ?? ""} required={!!x.until} t={t} />}
      {ask === "REDUCE" && (
        <p className="bookSum">
          <span>{t("New amount")}</span>
          <span>{money(x.reduceToPaise)}</span>
        </p>
      )}
      <Note value={r?.note} t={t} />
    </EntryForm>
  );
}
export function ReleaseForm({ actor, p, x, r, close, done, t }) {
  const [files, change] = useState([]),
    given = p.rows.filter((g) => g.kind === x.kind && g.word !== "ENDED");
  return (
    <EntryForm
      title={t(requestKinds[x.kind]) + " · " + p.projectName}
      press="Save the draft"
      {...{ close, done, t }}
      save={async (v, send) => {
        const body = { guaranteeId: v.guarantee || undefined, note: v.note, certificateFileId: await uploadPaper(actor, files, p.projectId) };
        return r ? send("bill/guarantee-requests/" + r.id, { version: r.version, ...body }) : send("bill/releases", { projectId: p.projectId, kind: x.kind, ...body });
      }}
    >
      <p className="siteNote">{x.release.text}</p>
      <p className="bookSum">
        <span>{x.release.duePart ? t(releaseParts[x.release.duePart]) : t("Amount")}</span>
        <span>{money(x.release.duePaise)}</span>
      </p>
      {(x.release.inExchange || given.length > 0) && (
        <label>
          {t("Guarantee in exchange")}
          <select name="guarantee" defaultValue={r?.guaranteeId ?? ""}>
            <option value="">{t("Choose")}</option>
            {given.map((g) => (
              <option key={g.id} value={g.id}>
                {g.number + " · " + money(g.amountPaise)}
              </option>
            ))}
          </select>
        </label>
      )}
      <FilePick {...{ actor, files, change, t }} projectId={p.projectId} label="Completion certificate" many={false} />
      <Note value={r?.note} t={t} />
    </EntryForm>
  );
}
export const SentForm = ({ r, today, close, done, t }) => (
  <EntryForm title={t("Record that it was sent") + " · " + r.reference} {...{ close, done, t }} save={(v, send) => send(`bill/guarantee-requests/${r.id}/sent`, v)}>
    <p className="siteNote">{t("Send the letter first, on paper or by mail. Then enter its day and number here.")}</p>
    <div className="sitePair">
      <Day label="Date of our letter" name="on" max={today} required t={t} />
      <Text label="Number of our letter" name="letterNo" maxLength={80} required t={t} />
    </div>
  </EntryForm>
);
export function AnswerForm({ actor, r, p, today, close, done, t }) {
  const [files, change] = useState([]),
    release = isRelease(r.kind);
  return (
    <EntryForm
      title={t("Record the answer") + " · " + r.reference}
      {...{ close, done, t }}
      save={async (v, send) =>
        send(`bill/guarantee-requests/${r.id}/answer`, {
          on: v.on,
          letterNo: v.letterNo,
          validTo: v.validTo || undefined,
          claimUntil: v.claimUntil || undefined,
          ...(release && { releasedPaise: paiseOf(v.amount) }),
          ...(r.kind === "REDUCE" && { amountPaise: paiseOf(v.amount) }),
          fileId: await uploadPaper(actor, files, p.projectId),
        })
      }
    >
      <div className="sitePair">
        <Day label={r.kind === "RETURN" ? "Returned on" : "Date of the answer"} name="on" min={r.sentOn} max={today} required t={t} />
        <Text label="Number of the letter" name="letterNo" maxLength={80} required t={t} />
      </div>
      {release && <Amount label="Released amount" name="amount" defaultValue={plain(r.amountPaise)} max={r.amountPaise / 100} t={t} />}
      {r.kind === "REDUCE" && <Amount label="New amount" name="amount" defaultValue={plain(r.amountPaise)} t={t} />}
      {r.kind === "RENEW" && (
        <div className="sitePair">
          <Day label="New last day" name="validTo" defaultValue={r.until ?? ""} required t={t} />
          <Day label="Claims until" name="claimUntil" t={t} />
        </div>
      )}
      <FilePick {...{ actor, files, change, t }} projectId={p.projectId} label={release || r.kind === "RETURN" ? "Letter of the client" : "Paper of the bank"} many={false} />
    </EntryForm>
  );
}
export const ReceiptForm = ({ r, today, close, done, t }) => (
  <EntryForm
    title={t("Record the receipt") + " · " + r.reference}
    press="Send for approval"
    {...{ close, done, t }}
    save={(v, send) => send(`bill/guarantee-requests/${r.id}/receipt`, { receivedOn: v.on, amountPaise: paiseOf(v.amount), bankRef: v.bankRef })}
  >
    <div className="sitePair">
      <Amount name="amount" defaultValue={plain(r.openPaise)} max={r.openPaise / 100} t={t} />
      <Day label="Received on" name="on" max={today} required t={t} />
    </div>
    <Text label="Bank reference (UTR)" name="bankRef" maxLength={60} required t={t} />
  </EntryForm>
);
export function GuaranteeForm({ actor, projects, today, close, done, t }) {
  const [files, change] = useState([]),
    [projectId, pick] = useState(projects[0].projectId);
  return (
    <EntryForm
      title={t("Enter a guarantee")}
      wide
      {...{ close, done, t }}
      save={async (v, send) =>
        send("bill/guarantees", {
          projectId,
          kind: v.kind,
          number: v.number,
          bank: v.bank,
          amountPaise: paiseOf(v.amount),
          issuedOn: v.issuedOn || undefined,
          validTo: v.validTo,
          claimUntil: v.claimUntil || undefined,
          fileId: await uploadPaper(actor, files, projectId),
        })
      }
    >
      <div className="sitePair">
        <label>
          {t("Project")}
          <select value={projectId} onChange={(e) => (pick(e.target.value), change([]))}>
            {projects.map((p) => (
              <option key={p.projectId} value={p.projectId}>
                {p.projectName}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("What it is for")}
          <select name="kind">
            {Object.entries(guaranteeKinds).map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="sitePair">
        <Text label="Number of the guarantee" name="number" maxLength={80} required t={t} />
        <Text label="Bank" name="bank" maxLength={120} required t={t} />
      </div>
      <div className="sitePair">
        <Amount name="amount" t={t} />
        <Day label="First day" name="issuedOn" max={today} t={t} />
      </div>
      <div className="sitePair">
        <Day label="Valid to" name="validTo" min={today} required t={t} />
        <Day label="Claims until" name="claimUntil" t={t} />
      </div>
      <FilePick {...{ actor, files, change, t }} projectId={projectId} label="Paper of the bank" many={false} />
    </EntryForm>
  );
}
export function CompleteForm({ actor, p, x, today, close, done, t }) {
  const [files, change] = useState([]);
  return (
    <EntryForm
      title={t("Complete the details") + " · " + x.number}
      {...{ close, done, t }}
      save={async (v, send) =>
        send("bill/guarantees/" + x.id, {
          version: x.version,
          bank: v.bank,
          issuedOn: v.issuedOn || undefined,
          claimUntil: v.claimUntil || undefined,
          validTo: v.validTo || undefined,
          fileId: await uploadPaper(actor, files, p.projectId),
        })
      }
    >
      <p className="siteNote">
        {x.validTo ? t("The amount and the last day change only with a paper of the bank, by a letter.") + " " + fullDate(x.validTo) : t("Enter the last day from the paper of the bank.")}
      </p>
      <Text label="Bank" name="bank" maxLength={120} defaultValue={x.bank ?? ""} required t={t} />
      <div className="sitePair">
        <Day label="First day" name="issuedOn" max={today} defaultValue={x.issuedOn ?? ""} t={t} />
        <Day label="Claims until" name="claimUntil" defaultValue={x.claimUntil ?? ""} t={t} />
      </div>
      {!x.validTo && <Day label="Valid to" name="validTo" t={t} />}
      <FilePick {...{ actor, files, change, t }} projectId={p.projectId} label="Paper of the bank" many={false} />
    </EntryForm>
  );
}
export function ChargeForm({ actor, p, x, today, close, done, t }) {
  const [files, change] = useState([]);
  return (
    <EntryForm
      title={t("Enter bank charges") + " · " + x.number}
      {...{ close, done, t }}
      save={async (v, send) =>
        send(`bill/guarantees/${x.id}/charges`, { on: v.on, amountPaise: paiseOf(v.amount), bankRef: v.bankRef, fileId: await uploadPaper(actor, files, p.projectId) })
      }
    >
      <p className="siteNote">{t("Accounts gets a note and books the charges from the bank statement.")}</p>
      <div className="sitePair">
        <Amount name="amount" t={t} />
        <Day label="Charged on" name="on" max={today} required t={t} />
      </div>
      <Text label="Bank reference (UTR)" name="bankRef" maxLength={60} required t={t} />
      <FilePick {...{ actor, files, change, t }} projectId={p.projectId} label="Advice of the bank" many={false} />
    </EntryForm>
  );
}
