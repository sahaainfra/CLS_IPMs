import { useState } from "react";
import { say as word } from "../../../shared/words/say";
import { subPapers } from "../../../shared/subApprovals";
import { approvalText } from "../../../shared/i18n/locales/te/approvals";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PaperHistory } from "../inv/PaperHistory";
import "../inv/stores.css";
import "./approvals.css";
const text = (language) => (key) => word(language, key);
// All that happened to one paper: who did what, when, and what it was before.
export const SubHistory = ({ entityType, entityId, language }) => (
  <div className="subTrail">
    <PaperHistory {...{ entityType, entityId, language, text }} />
  </div>
);
// Who made a subcontract paper, who checks and who approves it, and its history.
// `quiet` is for a page that decides with its own form.
export function SubProtocol({ docType, docId, language, ...more }) {
  const say = approvalText(language),
    [history, show] = useState(false);
  return (
    <section className="subProtocol">
      <DeskTabs label={say("Approval")}>
        {["Approval", "History"].map((label, i) => (
          <button
            key={label}
            type="button"
            aria-pressed={history === !!i}
            onClick={() => show(!!i)}
          >
            {say(label)}
          </button>
        ))}
      </DeskTabs>
      {history ? (
        <SubHistory
          entityType={subPapers[docType].entity}
          entityId={docId}
          language={language}
        />
      ) : (
        <ApprovalProtocol {...{ docType, docId, language, ...more }} />
      )}
    </section>
  );
}
