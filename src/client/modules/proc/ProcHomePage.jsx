import { useState } from "react";
import { indentsPath } from "../../../shared/procurement";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { BudgetCompare } from "../../platform/workdesk/BudgetCompare";
import { shortMoney } from "../../platform/workdesk/HomeWidgets";
import { ScopedHome } from "../../platform/workdesk/ScopedHome";
import { WhenVisible } from "../../platform/workdesk/WhenVisible";
import { HeadChart } from "../fin/setup/HeadChart";
import { homeConfig } from "./homeConfig";
import { procText } from "./words";
import "../fin/finance.css";
import "./proc.css";
// A budget revision on its way that lets stopped papers pass.
function Releases({ data, t }) {
  return data.releases.map((r) => (
    <p className="muted procRelease" key={r.project + r.reference}>
      {data.projects.find((p) => p.code === r.project)?.name}: {r.inForce}{" "}
      {t("in force")}. {r.reference} · {t("Waiting with")} {r.with} ·{" "}
      {t("would release")} {r.documents.join(", ")}
    </p>
  ));
}
const monthName = (month, lang) =>
  new Date(month + "-01").toLocaleDateString(
    lang === "te" ? "te-IN" : "en-GB",
    {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    },
  );
export default function ProcHomePage(props) {
  const { actor, route, scope, hasPath } = props,
    t = procText(actor.language),
    [version, reload] = useState(0);
  const opens = (row) => hasPath(row.link.split("?")[0]);
  return (
    <div className={"finSetup procHome" + (route.id ? "" : " folded")}>
      <ScopedHome
        key={version}
        {...props}
        authenticated
        module="proc"
        t={t}
        homeConfig={{
          ...homeConfig,
          text: t,
          // The page of indents comes with its own prompt.
          mainAction: hasPath(indentsPath) ? homeConfig.mainAction : null,
          rowToItem: (row, say) => ({
            ...homeConfig.rowToItem(row, say),
            openPermission: opens(row) ? undefined : "none",
          }),
          lead: (data) => <Releases data={data} t={t} />,
          extraFacts: (row) =>
            row.docType && (
              <WhenVisible key={row.id}>
                <ApprovalProtocol
                  docType={row.docType}
                  docId={row.docId}
                  language={actor.language}
                  onChange={() => reload((n) => n + 1)}
                />
              </WhenVisible>
            ),
          sidebar: (data) =>
            data.chart && (
              <HeadChart
                chart={{
                  ...data.chart,
                  data: data.chart.data.map(([month, ...values]) => [
                    monthName(month, actor.language) +
                      (data.chart.planned.includes(month)
                        ? " · " + t("planned")
                        : ""),
                    ...values,
                  ]),
                }}
                projects={data.projects}
                money={shortMoney}
                empty="No approved orders or plans in these months"
                t={t}
              />
            ),
        }}
        after={(data) =>
          !route.id &&
          data.compare.length > 0 && (
            <BudgetCompare
              module="proc"
              scope={scope}
              actor={actor}
              rows={data.compare}
              t={t}
            />
          )
        }
      />
    </div>
  );
}
