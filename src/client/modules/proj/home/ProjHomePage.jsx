import {BudgetCompare} from "../../../platform/workdesk/BudgetCompare";
import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { projectText } from "../labels";
import { homeConfig } from "./homeConfig";
import "../projects.css";
import "../milestones.css";
function HomeBody(props) {
  const { actor, route, go, scope } = props,
    t = projectText(actor.language);
  return (
    <div className={"projHome" + (route.id ? "" : " folded")}>
      <ScopedHome
        {...props}
        authenticated
        after={(data) =>
          data.nextMilestones?.length > 0 && (
            <div className="msHomeNext">
              {data.nextMilestones.map((m) => (
                <button
                  key={m.projectId}
                  onClick={() =>
                    go("/proj/project", "All", "", m.projectId, {
                      q: "milestones",
                    })
                  }
                >
                  <small>
                    {m.projectId} · {t("Next milestone")}
                  </small>
                  <strong>
                    {m.code} · {m.name}
                  </strong>
                  <span>
                    {m.left} {t("days left")}
                  </span>
                </button>
              ))}
            </div>
          )
        }
        t={t}
        module="proj"
        homeConfig={{
          ...homeConfig,
          text: t,
          headerMenu: (
            <div className="chips">
              <button onClick={() => go("/proj/projects", "All", "", scope)}>
                {t("Portfolio")}
              </button>
              <button
                onClick={() => go("/proj/risk-dashboard", "All", "", scope)}
              >
                {t("Risks")}
              </button>
            </div>
          ),
          extraFacts: (row) => <p className="projectNote">{t(row.state)}</p>,
        }}
      />
    </div>
  );
}

export default function ProjHomePage(props){return <><HomeBody {...props}/>{!props.route.id&&<BudgetCompare module="proj" scope={props.scope} actor={props.actor}/>}</>}
