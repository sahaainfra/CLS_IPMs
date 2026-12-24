import { useState } from "react";
import { ApprovalProtocol } from "../../../platform/workdesk/ApprovalProtocol";
import { BudgetCompare } from "../../../platform/workdesk/BudgetCompare";
import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { ChangeApproval } from "../ChangeApproval";
import { ChangedFields } from "../Changes";
import { finText } from "../words";
import { WhenVisible } from "../../../platform/workdesk/WhenVisible";
import { HeadChart } from "./HeadChart";
import { homeConfig } from "./homeConfig";
import "../finance.css";
function Detail({ row, t, language, reload }) {
  return (
    <>
      {row.remark && (
        <p>
          <b>{t("Remark")}</b> · {row.remark}
        </p>
      )}
      {row.withdrawReason && (
        <p>
          <b>{t("Withdrawn because")}</b> · {row.withdrawReason}
        </p>
      )}
      <ChangedFields
        changes={row.changes}
        t={t}
        open={["Waiting", "Sent back"].includes(row.status)}
      />
      {row.docType && (
        <WhenVisible>
          {row.kind === "change" ? (
            <ChangeApproval {...{ id: row.docId, t, language, reload }} />
          ) : (
            <ApprovalProtocol
              docType={row.docType}
              docId={row.docId}
              language={language}
              onChange={reload}
            />
          )}
        </WhenVisible>
      )}
    </>
  );
}
function Checklist({ lines, t }) {
  return (
    <section className="panel padBox finReady" aria-label={t("Ready to post")}>
      <h2>{t("Ready to post")}</h2>
      <ul>
        {lines.map((l) => (
          <li key={l.key} data-state={l.state}>
            <span>
              {t(l.label)}
              {l.project && <small className="muted"> · {l.project}</small>}
            </span>
            <b>
              {l.state === "ok" && "✓ "}
              {t(l.word)}
              {l.count != null && " · " + l.count}
            </b>
          </li>
        ))}
      </ul>
    </section>
  );
}
export default function FinSetupHomePage(props) {
  const { actor, route, scope, hasPath, go } = props,
    t = finText(actor.language),
    [version, reload] = useState(0);
  const actions = homeConfig.proposals.filter(
    (p) => hasPath(p.path) && actor.permissions.includes(p.permission),
  );
  return (
    <div className={"finSetup" + (route.id ? "" : " folded")}>
      <ScopedHome
        key={version}
        {...props}
        authenticated
        module="fin"
        t={t}
        homeConfig={{
          ...homeConfig,
          text: t,
          headerMenu: actions.length > 0 && (
            <div className="chips">
              {actions.map((p) => (
                <button
                  key={p.labelKey}
                  onClick={() => go(p.path, "All", "", scope, p.query)}
                >
                  {t(p.labelKey)}
                </button>
              ))}
            </div>
          ),
          lead: (data) => <Checklist lines={data.checklist} t={t} />,
          extraFacts: (row) => (
            <Detail
              key={row.id}
              {...{ row, t, language: actor.language }}
              reload={() => reload((n) => n + 1)}
            />
          ),
          sidebar: (data) => (
            <HeadChart chart={data.chart} projects={data.projects} t={t} />
          ),
        }}
      />
      {!route.id && <BudgetCompare module="fin" scope={scope} actor={actor} />}
    </div>
  );
}
