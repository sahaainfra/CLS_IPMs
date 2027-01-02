import { CircleCheck, CircleX, Lock } from "lucide-react";
import { acts, approvalTo } from "../../../shared/approvalAlerts";
import { fullDate, longDateTime } from "../../../shared/longDate";
import { cash } from "../../../shared/rupees";
import { say } from "../../../shared/words/say";
import "./approvalCard.css";
// The card of a final approval. Its face comes from the server for this reader; a
// paper that the reader may not open says its kind and No access, and no more.
/** What a paper is about: plain words of the paper, or a sentence with its values. */
export const aboutText = (about, lang) =>
  about ? (about.plain ?? say(lang, about.text, about.values)) : null;
export const stateWords = {
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  APPROVED: "Approved",
};
export function ApprovalCard({ card: c, language: lang, go, project = "" }) {
  const t = (key, values = {}) => say(lang, key, values),
    Icon = c.act === "REJECTED" ? CircleX : CircleCheck;
  if (c.noAccess)
    return (
      <article className="apCard" data-closed>
        <p className="apHead">
          <Lock size={15} aria-hidden="true" />
          <b>{t(acts[c.act])}</b>
          <span>{[t(c.title), c.project].filter(Boolean).join(" · ")}</span>
        </p>
        <p className="apMore">{t("No access")}</p>
      </article>
    );
  return (
    <article className="apCard" data-act={c.act} data-paper={c.docNo}>
      <p className="apHead">
        <Icon size={15} aria-hidden="true" />
        <b>{t(acts[c.act])}</b>
        <span>
          {[t(c.title), c.cycle > 1 && t("Cycle {n}", { n: c.cycle })].filter(Boolean).join(" · ")}
        </span>
      </p>
      <p className="apPaper">
        <b>{c.docNo}</b>
        {c.party && " · " + c.party}
      </p>
      {c.about && <p className="apMore">{aboutText(c.about, lang)}</p>}
      <p className="apMore">
        {c.project}
        {c.amountPaise != null && (
          <>
            {c.project && " · "}
            <b className="apMoney">{cash(c.amountPaise)}</b>
          </>
        )}
        {c.hidesAmount && (c.project ? " · " : "") + t("No amount")}
      </p>
      {c.levels.length > 0 && (
        <ol className="apLevels" aria-label={t("Approved by")}>
          {c.levels.map((name, i) => (
            <li key={i}>{name}</li>
          ))}
        </ol>
      )}
      {c.conditions.length > 0 && (
        <div className="apTerms">
          <b>{t("Approved with conditions")}</b>
          <ul>
            {c.conditions.map((x, i) => (
              <li key={i}>
                {[x.text, x.owner, x.due && t("due {day}", { day: fullDate(x.due) })].filter(Boolean).join(" · ")}
              </li>
            ))}
          </ul>
        </div>
      )}
      {c.held.length > 0 && (
        <div className="apTerms">
          <b>{t("Lines held back")}</b>
          <ul>
            {c.held.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </div>
      )}
      {c.now && (
        <p className="apMore">{t("Now: {state}", { state: t(stateWords[c.now] ?? c.now) })}</p>
      )}
      <div className="apFoot">
        <small>
          {[c.finalBy.name, longDateTime(c.at)].filter(Boolean).join(" · ")}
        </small>
        <button type="button" onClick={() => go(approvalTo(c.docType, c.docId), "All", "", project)}>
          {t("Open|button")}
        </button>
      </div>
    </article>
  );
}
