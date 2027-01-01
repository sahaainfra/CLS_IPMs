// What the pages of the penalties share: the amount with its working, the words of a
// step, the letter as a paper, and the form that agrees or sends back.
import { useState } from "react";
import { Printer } from "lucide-react";
import { ruleUnits } from "../../../shared/hse";
import { timeWords, warningFormat } from "../../../shared/hsePenalties";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { lineText } from "../qa/words";
import { EntryForm } from "../qa/testParts";
import { Reason } from "../qa/testForms";
import { rupees } from "../site/deskParts";
import "./hsePenalties.css";
/** Rupees as a person types them, in paise. */
export const paise = (text) => Math.round(Number(String(text ?? "").replaceAll(",", "")) * 100);
export const typed = (amount) => (amount === null || amount === undefined ? "" : (amount / 100).toFixed(2));
export const ruleWords = (x, t) => lineText({ text: x.words, te: x.te }, t);
// "2 × ₹5,000.00 · Per worker, per instance".
export const workingWords = (w, t) =>
  w.warning ? t("Written warning, no amount") : [(w.count > 1 || w.unit !== "DEFAULT" ? w.count + " × " : "") + rupees(w.unitPaise), t(ruleUnits[w.unit])].join(" · ");
export const DemoRate = ({ t }) => (
  <span className="siteState" data-demo-rate="">
    {t("Demo rate")}
  </span>
);
export const timeWord = (n, t) => t(timeWords(n));
const tones = { Acknowledged: "good", Approved: "good", "On bill": "good", Disputed: "bad", "Not acknowledged": "bad" };
export const NoteWord = ({ x, t }) =>
  x.debitNote ? (
    <span className="siteState" data-note={x.debitNote} data-tone={tones[x.debitNoteState]}>
      {x.debitNote} · {t(x.debitNoteState)}
    </span>
  ) : null;
// The step of a penalty: with whom it waits, or what became of it.
export const PenaltyWord = ({ x, t }) => {
  const words = {
    APPROVED: t("Approved"),
    PROPOSED: [t("Waiting"), x.waitingWith?.join(", ")].filter(Boolean).join(": "),
    SENT_BACK: t("Sent back"),
    NONE: x.letterId ? t("Warning letter") + " " + warningFormat.split("/").at(-1) : t("Not proposed yet"),
  };
  return (
    <span className="siteState" data-penalty={x.penaltyState} data-tone={x.penaltyState === "APPROVED" ? "good" : undefined}>
      {words[x.penaltyState]}
    </span>
  );
};
export function LetterButton({ id, reference, language, t }) {
  const [open, show] = useState(false);
  return (
    <>
      <button type="button" data-letter={id} onClick={() => show(true)}>
        <Printer size={16} aria-hidden="true" />
        {t("Warning letter")}
      </button>
      {open && <PrintSheet path={`hse/warning-letters/${id}/print`} fileName={"F-07 " + reference + ".pdf"} language={language} close={() => show(false)} t={t} plain />}
    </>
  );
}
export const Agree = ({ act, k, x, t }) => (
  <>
    <button type="button" className="primary" onClick={() => act({ k, way: "approve", x })}>
      {t("Approve")}
    </button>
    <button type="button" onClick={() => act({ k, way: "return", x })}>
      {t("Send back")}
    </button>
  </>
);
/** One step by this person. The remark is needed to send a paper back. @param {any} props */
export function StepForm({ path, way, children, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t(way === "approve" ? "Approve" : "Send back")}
      press={way === "approve" ? "Approve" : "Send back"}
      save={(v, send) => send(path, { action: way, ...(v.reason && { comment: v.reason }) })}
    >
      {children}
      {way === "return" && <Reason t={t} least={5} />}
    </EntryForm>
  );
}
export const PenaltiesOff = ({ t }) => (
  <p className="siteCard siteNote" role="status" data-off="">
    {t("Penalties are off for this project")}
  </p>
);
/** Where the penalty of the client is on its way to the subcontractor. */
export const backWords = (x, t) =>
  x.backState === "WAITING" && x.waitingWith.length ? `${t("Waiting")}: ${x.waitingWith.join(", ")}` : x.debitNoteState && x.debitNoteState !== "On bill" ? t("Recovery pending") : t(x.backWord);
