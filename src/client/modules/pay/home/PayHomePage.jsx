import { PageHeader } from "../../../platform/workdesk/PageHeader";
import {BudgetCompare} from "../../../platform/workdesk/BudgetCompare";
import { Ellipsis } from "lucide-react";
import { masterPath } from "../../../../shared/payComponents";
import { MissingAccounts } from "../Bank";
import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { useModuleHome } from "../../../platform/workdesk/useModuleHome";
import { homeConfig, value } from "./homeConfig";
import { payText } from "../labels";
import "../pay.css";
function Source({ route, t, go }) {
  const { data, error, offline, retry } = useModuleHome(
      "pay",
      route.project || "all",
    ),
    tile = homeConfig.tiles.find((x) => x.key === route.q);
  if (error || offline)
    return <button onClick={retry}>{t("Try again")}</button>;
  if (!data)
    return (
      <div role="status" className="panel setupLoading">
        {t("Loading")}
      </div>
    );
  const r = data.work.find((x) => x.id === route.id);
  return (
    <section className="updates">
      <PageHeader t={t} parent={t("Payroll")} back={()=>go("/pay/home","All",route.id||"")}
        title={tile?t(tile.labelKey):r?t(r.title):t("Payroll")}/>
      {tile ? (
        <>
          {data.periods.map((p) => (
            <article className="panel stack" key={p.id}>
              <b>
                {p.projectId} · {p.month}
              </b>
              <strong>{value(tile.key, p[tile.key])}</strong>
              {tile.key === "statutoryPaise" && p.statutoryDue}
            </article>
          ))}
          {!data.periods.length && t("No records")}
        </>
      ) : r ? (
        <article className="panel stack">
          <b>
            {r.number} · {r.project}
          </b>
          {r.reference}
          <div>
            {t(r.label)} · {r.owner} · {r.due}
          </div>
          {r.approval && (
            <button
              onClick={() =>
                go("/work/approvals", "All", r.id, r.project, {
                  q: r.kind === "overtime" ? "PAY_OVERTIME" : "HR_PAYROLL",
                })
              }
            >
              {t("Review approvals")} · {r.approval}
            </button>
          )}
        </article>
      ) : (
        t("No records")
      )}
    </section>
  );
}
function HomeBody(props) {
  const { actor, route, go, hasPath } = props,
    t = payText(actor.language);
  if (route.q === "missingAccounts")
    return <MissingAccounts {...{ actor, route, t, go }} />;
  if (route.tab === "record" || route.q)
    return <Source {...{ route, go, t }} />;
  const config = {
    ...homeConfig,
    mainAction: hasPath("/payroll/runs") ? homeConfig.mainAction : null,
    headerMenu: hasPath(masterPath) && (
      <details
        className="payMenu"
        onKeyDown={(e) => {
          if (e.key === "Escape") e.currentTarget.open = false;
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget))
            e.currentTarget.open = false;
        }}
      >
        <summary aria-label={t("Payroll menu")}>
          <Ellipsis />
        </summary>
        <a
          className="panel"
          href={"#" + masterPath + "?project=" + (route.project || "all")}
        >
          {t("Pay components list")}
        </a>
      </details>
    ),
  };
  return (
    <div className="payHome">
      <ScopedHome
        {...props}
        module="pay"
        homeConfig={config}
        t={t}
        authenticated
      />
      {hasPath("/payroll/reports")&&<nav className="chips"><a className="panel" href={"#/payroll/costs?project="+(route.project||"all")}>{t("Payroll costs")}</a><a className="panel" href={"#/payroll/reports?project="+(route.project||"all")}>{t("Reports")}</a></nav>}
    </div>
  );
}

export default function PayHomePage(props){return <><HomeBody {...props}/>{!props.route.id&&<BudgetCompare module="pay" scope={props.scope} actor={props.actor}/>}</>}
