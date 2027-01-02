// What the pages of the tenders share: the way between them, the time that is left, and
// the list with pages.
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { decisionPath, tenderPath } from "../../../../shared/tenders";
import { ApiState } from "../../../platform/workdesk/ApiState";
import { tenderText } from "../tenderWords";
import "../rateSetup.css";
import "../tenderData.css";
import "./tenders.css";
/** "3 h left" and soon, "in 5 days", or nothing when the time is over. now: the clock of
 *  the server. */
export function timeLeft(at, now, t) {
  const hours = (Date.parse(at) - Date.parse(now)) / 3600000;
  if (!at || hours <= 0) return null;
  return hours < 96
    ? { soon: true, words: t("{n} h left", { n: Math.max(1, Math.floor(hours)) }) }
    : { soon: false, words: t("in {n} days", { n: Math.floor(hours / 24) }) };
}
export function useDesk({ actor, go, scope }) {
  const words = tenderText(actor.language);
  return {
    ...words,
    words,
    openTender: (id, q = "") => go(tenderPath, "All", id, scope, q ? { q } : {}),
    openDecision: (id) => go(decisionPath, "All", id, scope),
  };
}
export const Wait = ({ error, t }) => (error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading…")}</p>);
/** Words that are typed go into the address after a short rest. */
export function useTyped(value, save) {
  const [text, type] = useState(value);
  useEffect(() => type(value), [value]);
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => save(text), 400);
    return () => clearTimeout(timer);
  }, [text]);
  return [text, type];
}
export function Pages({ page, turn, t }) {
  const last = Math.max(1, Math.ceil(page.total / page.size));
  if (last < 2) return null;
  return (
    <div className="tdrPages">
      <button type="button" disabled={page.page <= 1} onClick={() => turn(page.page - 1)}>
        <ChevronLeft size={16} aria-hidden="true" />
        {t("Previous")}
      </button>
      <span>
        {page.page} / {last}
      </span>
      <button type="button" disabled={page.page >= last} onClick={() => turn(page.page + 1)}>
        {t("Next")}
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
export const crore = (paise) => (paise === null || paise === undefined ? "—" : "₹" + (paise / 1e9).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " Cr");
