import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useState } from "react";
import { papers } from "../../../shared/stores";
import { approvalText } from "../../../shared/i18n/locales/te/approvals";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PaperHistory } from "./PaperHistory";
// Who made a paper of Stores, who decides about it, and all that happened to it.
export function PaperProtocol({
  docType,
  docId,
  language,
  onChange = undefined,
}) {
  const say = approvalText(language),
    [history, show] = useState(false);
  return (
    <section className="panel padBox storesProtocol">
      <DeskTabs className="storesTabs" label={say("Approval")}>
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
        <PaperHistory
          entityType={papers[docType].entity}
          entityId={docId}
          language={language}
        />
      ) : (
        <ApprovalProtocol {...{ docType, docId, language, onChange }} />
      )}
    </section>
  );
}
