import { ChevronRight, CircleAlert, CircleCheck, Link2 } from "lucide-react";
import { failReasons } from "../../../shared/finPostings";
import {
  postedStates,
  stepLabels,
  traceFlag,
  traceTo,
  traceView,
} from "../../../shared/finTrace";
import { fullDate } from "../../../shared/longDate";
import { cash } from "../../../shared/rupees";
import { say } from "../../../shared/words/say";
import { useServerData } from "../shell/useNavigation";
import "./docLinkBar.css";
// One line on the page of any paper of money: is it in the books, and where is
// its money now. It opens the whole chain. A person without the right, or a
// paper that has no money line, sees nothing.
/** @param {{type:string,id:string,actor:any,go:any,scope?:string}} props */
export default function DocLinkBar({ type, id, actor, go, scope = "" }) {
  const allowed =
      actor.permissions?.includes(traceView) &&
      actor.flags?.includes(traceFlag),
    { data } = useServerData(
      allowed,
      "fin/doc-bar/" + type + "/" + encodeURIComponent(id),
    ),
    lang = actor.language,
    t = (words, values = {}) => say(lang, words, values);
  if (!data) return null;
  const { posted } = data,
    bad = posted.state === "FAILED",
    good = posted.state === "POSTED",
    Icon = bad ? CircleAlert : good ? CircleCheck : Link2,
    // The step after this one that has a paper, and what is open.
    next = data.next.at(-1);
  const parts = [
    ...posted.journals
      .filter((j) => j.kind !== "REVERSAL" && !j.reversedBy)
      .map((j) => j.number),
    bad && t(failReasons[posted.reason] ?? "The paper cannot be read"),
    next &&
      t(stepLabels[next.step]) +
        " " +
        [next.no, next.day && fullDate(next.day)].filter(Boolean).join(", "),
    ...data.open.map(
      (o) =>
        t(stepLabels[o.step]) +
        ": " +
        t("Open {amount}", { amount: cash(o.openPaise) }) +
        (o.due ? ", " + t("due {day}", { day: fullDate(o.due) }) : ""),
    ),
  ].filter(Boolean);
  const where = t("Where this money went");
  return (
    <div className="docBar" data-posted={posted.state}>
      <Icon size={16} aria-hidden="true" />
      <span>
        <b>{t(postedStates[posted.state])}</b>
        {parts.map((words, i) => (
          <span key={i}> · {words}</span>
        ))}
      </span>
      <button
        type="button"
        aria-label={where}
        onClick={() => go(traceTo(data.type, data.id), "All", "", scope)}
      >
        <span>{where}</span>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
