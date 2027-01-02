// The approval of one record of Quality, the words of its people, and all that happened to
// it. The page of the record decides with its own buttons; the thread changes nothing.
import { useState } from "react";
import { Link2, ShieldCheck } from "lucide-react";
import { qaPapers, groupEntity } from "../../../shared/qaApprovals";
import { Overlay } from "../../platform/shell/ShellParts";
import { PeopleGroup } from "../site/PeopleGroup";
import { RecordProtocol } from "../site/SiteProtocol";
import { moment, StateWord } from "./rfiParts";
import "../site/siteOptions.css";
import "../site/workDesk.css";
import "./approvals.css";
const lineWords = { OPEN: "Waiting", CLEARED: "Cleared", REJECTED: "Rejected", RETAKEN: "Asked again" };
// How one attempt of an RFI ended, element by element. A sibling that waits keeps the end
// of the attempt open.
function SignOff({ x, t }) {
  if (!x.finalizedAt && !x.elements.length && !x.before && !x.after) return null;
  return (
    <div className="qaSignOff" data-finalized={x.finalizedAt ? "" : undefined}>
      <p>
        <b>{t("Attempt")} {x.attempt}</b>
        {" · "}
        {x.finalizedAt
          ? [t(x.outcome), moment(x.finalizedAt) + " IST", x.finalizedBy].filter(Boolean).join(" · ")
          : t("Not finalized") + (x.of > 1 ? ` · ${t("Cleared elements")} ${x.cleared} / ${x.of}` : "")}
      </p>
      {x.elements.length > 0 && (
        <ul className="siteLevels">
          {x.elements.map((e) => (
            <li key={e.element} data-element={e.element}>
              <span>
                <b>{e.element}</b>
                <small>{[e.result && t(e.result), e.by, e.decidedAt && moment(e.decidedAt)].filter(Boolean).join(" · ")}</small>
              </span>
              <StateWord state={e.state} word={lineWords[e.state]} t={t} />
            </li>
          ))}
        </ul>
      )}
      {[["Re-inspection of", x.before], ["Asked again as", x.after]].map(
        ([label, r]) =>
          r && (
            <p key={label}>
              {t(label)} {r.reference} · {t(r.stateWord)}
              {r.finalizedAt && " · " + moment(r.finalizedAt)}
            </p>
          ),
      )}
    </div>
  );
}
function About({ p, t }) {
  return (
    <>
      {p.plan && (
        <ol className="qaPlan">
          {p.plan.map((s) => (
            <li key={s.no}>
              <b>{t(s.title)}</b> <small>{[t(s.what), t(s.type)].join(" · ")}</small>
            </li>
          ))}
        </ol>
      )}
      {p.signOff && <SignOff x={p.signOff} t={t} />}
      {p.linked?.length > 0 && (
        <div className="qaLinked" aria-label={t("Linked records")}>
          {p.linked.map((x) => (
            <a key={x.docType + x.id} href={"#" + x.link} data-linked={x.reference}>
              <Link2 size={14} aria-hidden="true" />
              {[x.reference, ...x.words.map((w) => t(w))].join(" · ")}
            </a>
          ))}
        </div>
      )}
    </>
  );
}
/** @param {{actor:any,docType:string,docId:string,projectId:string,t:any,quiet?:boolean,onChange?:()=>void,later?:(text:string)=>any}} props */
export const QaProtocol = ({ t, quiet = true, ...props }) => (
  <RecordProtocol
    {...props}
    quiet={quiet}
    entity={qaPapers[props.docType].entity}
    about={(p) => <About p={p} t={t} />}
  />
);
/** For a record that stands in a list: its approval opens over the page.
 * @param {{actor:any,docType:string,docId:string,projectId:string,t:any,label?:string}} props */
export function ProtocolButton({ label = "Approval and thread", ...props }) {
  const { t } = props,
    [open, show] = useState(false);
  return (
    <>
      <button type="button" data-act="protocol" onClick={() => show(true)}>
        <ShieldCheck size={15} aria-hidden="true" />
        {t(label)}
      </button>
      {open && (
        <Overlay title={t(label)} close={() => show(false)} t={t}>
          <QaProtocol {...props} />
          <div className="siteActs">
            <button type="button" onClick={() => show(false)}>
              {t("Close")}
            </button>
          </div>
        </Overlay>
      )}
    </>
  );
}
export const QualityGroup = (props) => (
  <PeopleGroup
    {...props}
    entity={groupEntity}
    title="Quality group"
    hint="Write the number of a record, like RFI-0144, to link it."
  />
);
