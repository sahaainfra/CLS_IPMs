import { approvalsPath } from "../../../shared/stores";
import { approvalText } from "../../../shared/i18n/locales/te/approvals";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { Shell } from "../proc/parts";
import { storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
// Who checks and who approves each paper, and from which amount. To read only.
const kinds = { CHECK: "Check", APPROVE: "Approve", FINANCE: "Finance" };
export default function ApprovalRules({ actor, go, scope }) {
  const t = storesText(actor.language),
    say = approvalText(actor.language),
    { data, error } = useServerData(
      true,
      "inv/approval-rules",
      "",
      { projectId: scope || "all" },
      "",
      true,
    ),
    name = (x) => (say(x) === x ? t(x) : say(x)),
    title = t("Approval rules"),
    back = () => go(approvalsPath, "All", "", scope);
  if (!data) return <Shell {...{ title, back, error, t }} />;
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader t={t} title={title} parent={t("Stores")} back={back} />
      <p className="muted storesNote">
        {t("The maker never checks or approves their own paper.")}{" "}
        {t("One person takes one step only.")}{" "}
        {t("The amounts are provisional.")}
      </p>
      <ul className="panel procCards storesRuleList">
        {data.rules.map((r) => (
          <li key={r.docType}>
            <div>
              <b>
                {name(r.title)}
                {r.prefix && <span className="muted"> · {r.prefix}</span>}
              </b>
              <small>
                {t("Made by")} {say(r.maker)}
              </small>
            </div>
            <ol>
              {r.steps.map((s) => (
                <li key={s.label} data-kind={s.kind}>
                  <span className="muted">{say(kinds[s.kind])}</span>
                  <span>
                    {say(s.label)}
                    {s.when && <small>{say(s.when)}</small>}
                  </span>
                </li>
              ))}
            </ol>
            <small>
              {t("Until then")}: {say(r.stops)}
              {r.goesOn &&
                " · " + t("A difference goes on as") + " " + name(r.goesOn)}
            </small>
          </li>
        ))}
      </ul>
    </div>
  );
}
