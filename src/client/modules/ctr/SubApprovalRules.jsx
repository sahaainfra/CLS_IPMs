import { ScrollText } from "lucide-react";
import { say as word } from "../../../shared/words/say";
import { approvalText } from "../../../shared/i18n/locales/te/approvals";
import { subApprovalsPath, subRulesPath } from "../../../shared/subApprovals";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { Projects } from "./closingParts";
import "./measurements.css";
import "./debitNotes.css";
import "./closing.css";
import "./approvals.css";
// Who checks and who approves each subcontract paper, and from which amount.
// To read only: the steps come from the server.
const kinds = {
  CHECK: "Check",
  APPROVE: "Approve",
  FINANCE: "Finance",
  OUTSIDE: "Subcontractor",
};
export default function SubApprovalRules({ actor, go, scope }) {
  const t = (key) => word(actor.language, key),
    say = approvalText(actor.language),
    { data, error } = useServerData(
      true,
      "ctr/approval-rules",
      "",
      { projectId: scope || "all" },
      "",
      true,
    );
  return (
    <div className="jmsPage jmsStack notePage">
      <PageHeader
        title={t("Approval rules")}
        t={t}
        glyph={<ScrollText />}
        back={() => go(subApprovalsPath, "All", "", scope)}
      />
      {!data ? (
        <p role={error ? "alert" : "status"}>
          {t(error?.message || "Loading…")}
        </p>
      ) : (
        <>
          <p className="subRuleNote">
            {t("The maker never checks or approves their own paper.")}{" "}
            {t("One person takes one step only.")}{" "}
            {t("The amounts are provisional.")}
          </p>
          {(!scope || scope === "all") && data.projects.length > 1 && (
            <Projects
              d={data}
              t={t}
              change={(p) => go(subRulesPath, "All", "", p)}
            />
          )}
          <div className="subRules">
            {data.rules.map((r) => (
              <section className="noteCard" key={r.docType}>
                <DeskSection title={t(r.title)} icon={ScrollText}>
                  <div className="noteRow">
                    <span>{t("Made by")}</span>
                    <b>{t(r.maker)}</b>
                  </div>
                  {r.prefix && (
                    <div className="noteRow">
                      <span>{t("Document")}</span>
                      <b>{r.prefix}</b>
                    </div>
                  )}
                  <ol className="subSteps">
                    {r.steps.map((s, i) => (
                      <li key={i} data-kind={s.kind}>
                        <span className="noteState">{say(kinds[s.kind])}</span>
                        <span>
                          <b>{say(s.label)}</b>
                          {s.when && <small>{say(s.when)}</small>}
                        </span>
                      </li>
                    ))}
                  </ol>
                  <p className="noteWords muted">
                    <small>
                      {t("Until then")}: {t(r.stops)}
                    </small>
                  </p>
                </DeskSection>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
