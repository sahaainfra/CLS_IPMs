// The approval of one record of the site, the words of its people, and all that
// happened to it. A decision is taken in the approval only: the thread says what
// was discussed and changes nothing.
import { useState } from "react";
import { MessageSquare } from "lucide-react";
import { hindranceCauses } from "../../../shared/site";
import { fullDate } from "../../../shared/longDate";
import { paperOf } from "../../../shared/siteApprovals";
import { purposes, requestStates } from "../../../shared/qa";
import { say } from "../../../shared/words/say";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { RecordThread } from "../../platform/workdesk/RecordThread";
import { PaperHistory } from "../inv/PaperHistory";
import { quantity } from "./deskParts";
import "../inv/stores.css";
import "./approvals.css";
const historyText = (language) => (key) => say(language, key);
// What the paper is about, in one line.
export const factOf = (fact, t) =>
  [
    fact.day && fullDate(fact.day),
    fact.people !== undefined && t("{n} people", { n: fact.people }),
    fact.text,
    fact.milli !== undefined && quantity(fact.milli, fact.unit),
    fact.more > 0 && t("{n} more", { n: fact.more }),
    fact.cause && t(hindranceCauses[fact.cause]),
  ]
    .filter(Boolean)
    .join(" · ");
// The work, the drawing with the revision it was made from, and the inspection
// that go with the paper to the one who decides.
export function Carried({ carried, t }) {
  const { activities = [], drawings = [], inspections = [] } = carried ?? {},
    rows = [
      [
        "Activity",
        activities.map((a) => (
          <span key={a.id}>
            {a.title} <small>{a.code}</small>
          </span>
        )),
      ],
      [
        "Drawing",
        drawings.map((d) => (
          <span key={d.revisionId} data-revision={d.revision}>
            {d.drawingNo + " Rev " + d.revision}{" "}
            {d.replacedBy ? (
              <small data-tone="bad">
                {t("Replaced by {revision}", { revision: "Rev " + d.replacedBy })}
              </small>
            ) : (
              <small>{t(d.statusWord)}</small>
            )}
          </span>
        )),
      ],
      [
        "Inspection",
        inspections.map((x) => (
          <span key={x.id}>
            {x.reference}{" "}
            <small>
              {[t(purposes[x.purpose] ?? x.title), t(requestStates[x.state] ?? x.state)].join(" · ")}
            </small>
          </span>
        )),
      ],
    ].filter(([, list]) => list.length);
  return (
    rows.length > 0 && (
      <dl className="apprCarried">
        {rows.map(([label, list]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{list}</dd>
          </div>
        ))}
      </dl>
    )
  );
}
/** @param {{actor:any,docType:string,docId:string,projectId:string,onChange?:()=>void,thread?:any,quiet?:boolean}} props */
export const SiteProtocol = (props) => (
  <RecordProtocol {...props} entity={paperOf(props.docType).entity} />
);
/**
 * The same for every module whose papers have a thread and a history.
 * entity: the table of the record.
 * thread: what a page shows as the thread when the record keeps its words itself.
 * quiet: the page decides with its own buttons.
 * about: what a module adds to the card of the paper.
 * later: keeps a message on the phone while there is no signal.
 * @param {{actor:any,entity:string,docType:string,docId:string,projectId:string,onChange?:()=>void,thread?:any,quiet?:boolean,about?:(p:any)=>any,later?:(text:string)=>any}} props
 */
export function RecordProtocol({
  actor,
  entity,
  docType,
  docId,
  projectId,
  onChange = undefined,
  thread = undefined,
  quiet = false,
  about = undefined,
  later = undefined,
}) {
  const t = (key, values = {}) => say(actor.language, key, values),
    [tab, show] = useState("Approval");
  return (
    <section className="siteCard apprProtocol" data-protocol={docType}>
      <DeskTabs label={t("Approval")}>
        {["Approval", "Thread", "History"].map((label) => (
          <button
            key={label}
            type="button"
            aria-pressed={tab === label}
            onClick={() => show(label)}
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      {tab === "Thread" ? (
        <>
          <p className="siteNote">
            {t("Nothing is approved here. A decision is taken in the approval.")}
          </p>
          {thread ?? (
            <RecordThread
              {...{ actor, projectId }}
              entityType={entity}
              entityId={docId}
              later={later}
            />
          )}
        </>
      ) : tab === "History" ? (
        <PaperHistory
          entityType={entity}
          entityId={docId}
          language={actor.language}
          text={historyText}
        />
      ) : (
        <ApprovalProtocol
          {...{ docType, docId, onChange, quiet }}
          language={actor.language}
          card={(p) => (
            <>
              {p.fact && <p className="apprFact">{factOf(p.fact, t)}</p>}
              <Carried carried={p.carried} t={t} />
              {about?.(p)}
              {p.said > 0 && (
                <button
                  type="button"
                  className="apprSaid"
                  onClick={() => show("Thread")}
                >
                  <MessageSquare size={15} aria-hidden="true" />
                  {t("Discussed in the thread")} · {p.said}
                </button>
              )}
            </>
          )}
        />
      )}
    </section>
  );
}
